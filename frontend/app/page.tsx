"use client";

import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Database,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  Github,
  Globe,
  Languages,
  LayoutDashboard,
  Linkedin,
  Link2,
  LockKeyhole,
  LogOut,
  Loader2,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Settings,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { createClient as createSupabaseClient } from "../utils/supabase/client";

type View = "profile" | "find" | "review" | "settings";
type Status = "shortlisted" | "needs_review" | "applied" | "skipped";

type Contact = {
  email?: string | null;
  phone?: string | null;
  linkedin?: string | null;
  address?: string | null;
  website?: string | null;
  github?: string | null;
};

type ProfileResponse = {
  profile: Record<string, unknown>;
  private_contact?: Contact;
  source_filename?: string | null;
  updated_at?: string | null;
  profile_required?: boolean;
  warnings?: string[];
};

type Application = {
  id: string;
  status: Status;
  job: {
    title?: string;
    company?: string;
    location?: string;
    platform?: string;
    link?: string;
    posted_age?: string | null;
    posted_at?: string | null;
    description?: string | null;
    salary?: string | null;
  };
  match: {
    score?: number;
    reason?: string;
    matched_roles?: string[];
    matched_skills?: string[];
    missing_skills?: string[];
    matched_skill_groups?: Record<string, string[]>;
  };
};

type DiscoverResponse = {
  matches?: Application[];
  saved?: Application[];
  warnings?: Array<string | { source?: string; message?: string; url?: string }>;
};

type DiscoveryOutcome = {
  savedCount: number;
  sourceCount: number;
  warningCount: number;
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

const SOURCE_OPTIONS = [
  ["linkedin", "LinkedIn", "Limited"],
  ["naukrigulf", "NaukriGulf", "Limited"],
  ["bayt", "Bayt", "Available"],
  ["gulftalent", "GulfTalent", "Limited"],
  ["tanqeeb", "Tanqeeb", "Available"],
  ["wuzzuf", "Wuzzuf", "Available"],
  ["forasna", "Forasna", "Limited"],
  ["akhtaboot", "Akhtaboot", "Available"],
  ["indeed", "Indeed UAE", "Limited"],
  ["greenhouse", "Greenhouse", "Config"],
  ["lever", "Lever", "Config"],
  ["ashby", "Ashby", "Config"],
] as const;

const DEFAULT_SOURCES = ["linkedin", "naukrigulf", "bayt", "gulftalent", "indeed"];
const STATUS_LABELS: Record<Status, string> = {
  shortlisted: "Shortlisted",
  needs_review: "Needs Review",
  applied: "Applied",
  skipped: "Skipped",
};

export default function JobCopilotWorkspace() {
  const [activeView, setActiveView] = useState<View>("review");
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoveryOutcome, setDiscoveryOutcome] = useState<DiscoveryOutcome | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [jobDetails, setJobDetails] = useState<Application | null>(null);
  const [pendingRemove, setPendingRemove] = useState<Application | null>(null);
  const [query, setQuery] = useState("");
  const [location, setLocation] = useState("");
  const [postedWithin, setPostedWithin] = useState("7");
  const [selectedSources, setSelectedSources] = useState<string[]>(DEFAULT_SOURCES);
  const [minimumMatchScore, setMinimumMatchScore] = useState(60);
  const [resultSaveLimit, setResultSaveLimit] = useState(10);
  const [workMode, setWorkMode] = useState<StoredUserSettings["work_mode"]>("any");
  const [profileSearchInitialized, setProfileSearchInitialized] = useState(false);
  const [queueSearch, setQueueSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [sortKey, setSortKey] = useState("score");
  const [userEmail, setUserEmail] = useState("");
  const [userProvider, setUserProvider] = useState("");
  const discoveryController = useRef<AbortController | null>(null);

  useEffect(() => {
    void loadAll();
    void loadCurrentUser();
  }, []);

  useEffect(() => {
    if (!selectedId && applications.length) {
      setSelectedId(applications[0].id);
    }
  }, [applications, selectedId]);

  useEffect(() => {
    const availableSources = new Set(applications.map((application) => application.job.platform || "Other"));
    if (sourceFilter !== "all" && !availableSources.has(sourceFilter)) {
      setSourceFilter("all");
    }
  }, [applications, sourceFilter]);

  useEffect(() => {
    if (profileSearchInitialized || !profile?.profile) return;
    const profileRoles = profileList(profile.profile, "target_roles");
    const profileLocations = profileList(profile.profile, "locations");
    if (!profile.profile.name && !profileRoles.length) return;
    setQuery(profileRoles[0] ?? "");
    setLocation((current) => current || profileLocations[0] || "");
    setProfileSearchInitialized(true);
  }, [profile, profileSearchInitialized]);

  async function loadAll() {
    setIsLoading(true);
    await Promise.all([loadProfile(), loadApplications()]);
    setIsLoading(false);
  }

  async function loadCurrentUser() {
    const supabase = createSupabaseClient();
    const { data } = await supabase.auth.getUser();
    setUserEmail(data.user?.email ?? "");
    setUserProvider(String(data.user?.app_metadata?.provider || "email"));
    if (data.user) {
      const { data: storedSettings } = await supabase
        .from("user_settings")
        .select("default_location,posted_within_days,min_match_score,save_limit,work_mode,default_sources")
        .eq("user_id", data.user.id)
        .maybeSingle();
      if (storedSettings) {
        if (storedSettings.default_location) setLocation(storedSettings.default_location);
        setPostedWithin(storedSettings.posted_within_days == null ? "any" : String(storedSettings.posted_within_days));
        setMinimumMatchScore(storedSettings.min_match_score ?? 60);
        setResultSaveLimit(storedSettings.save_limit ?? 10);
        setWorkMode((storedSettings.work_mode as StoredUserSettings["work_mode"]) ?? "any");
        if (storedSettings.default_sources?.length) setSelectedSources(storedSettings.default_sources);
      }
    }
  }

  async function logout() {
    const supabase = createSupabaseClient();
    await supabase.auth.signOut();
    window.location.href = "/login";
  }

  async function apiFetch(path: string, init: RequestInit = {}) {
    const supabase = createSupabaseClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const headers = new Headers(init.headers);

    if (session?.access_token) {
      headers.set("Authorization", `Bearer ${session.access_token}`);
    }

    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      cache: init.cache ?? "no-store",
    });

    if (response.status === 401) {
      window.location.href = "/login";
    }

    return response;
  }

  async function loadProfile() {
    setError("");
    try {
      const response = await apiFetch("/profile");
      if (!response.ok) throw new Error("Could not load profile.");
      const payload = (await response.json()) as ProfileResponse;
      setProfile(payload);
      setWarnings(payload.warnings ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load profile.");
    }
  }

  async function loadApplications() {
    try {
      const response = await apiFetch("/applications");
      if (!response.ok) throw new Error("Could not load jobs.");
      setApplications((await response.json()) as Application[]);
    } catch {
      setApplications([]);
    }
  }

  async function uploadResume(file: File | null) {
    if (!file) return;
    setError("");
    setWarnings([]);
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await apiFetch("/profile/resume", {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not upload resume.");
      const payload = (await response.json()) as ProfileResponse;
      setProfile(payload);
      setWarnings(payload.warnings ?? []);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload resume.");
    } finally {
      setIsUploading(false);
    }
  }

  async function discoverJobs() {
    setError("");
    setWarnings([]);
    setDiscoveryOutcome(null);
    setIsDiscovering(true);
    const controller = new AbortController();
    discoveryController.current = controller;
    try {
      const response = await apiFetch("/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          query,
          location,
          sources: selectedSources,
          posted_within_days: postedWithin === "any" ? null : Number(postedWithin),
          min_score: minimumMatchScore,
          save_limit: resultSaveLimit,
        }),
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not discover jobs.");
      const payload = (await response.json()) as DiscoverResponse;
      setWarnings((payload.warnings ?? []).map(warningText));
      await loadApplications();
      setDiscoveryOutcome({
        savedCount: (payload.matches ?? payload.saved ?? []).length,
        sourceCount: selectedSources.length,
        warningCount: payload.warnings?.length ?? 0,
      });
    } catch (discoverError) {
      if (!(discoverError instanceof DOMException && discoverError.name === "AbortError")) {
        setError(discoverError instanceof Error ? discoverError.message : "Could not discover jobs.");
      }
    } finally {
      discoveryController.current = null;
      setIsDiscovering(false);
    }
  }

  function cancelDiscovery() {
    discoveryController.current?.abort();
  }

  async function updateStatus(applicationId: string, status: Status) {
    setError("");
    try {
      const response = await apiFetch(`/applications/${applicationId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not update status.");
      const updated = (await response.json()) as Application;
      setApplications((current) => current.map((item) => (item.id === applicationId ? updated : item)));
      setJobDetails((current) => (current?.id === applicationId ? updated : current));
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Could not update status.");
    }
  }

  async function confirmRemove() {
    if (!pendingRemove) return;
    setError("");
    try {
      const response = await apiFetch(`/applications/${pendingRemove.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not remove job.");
      setApplications((current) => current.filter((application) => application.id !== pendingRemove.id));
      if (selectedId === pendingRemove.id) setSelectedId("");
      setPendingRemove(null);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove job.");
    }
  }

  async function clearAllApplications() {
    setError("");
    try {
      await Promise.all(
        applications.map(async (application) => {
          const response = await apiFetch(`/applications/${application.id}`, { method: "DELETE" });
          if (!response.ok) throw new Error("Could not clear all saved jobs.");
        }),
      );
      setApplications([]);
      setSelectedId("");
      setJobDetails(null);
    } catch (clearError) {
      setError(clearError instanceof Error ? clearError.message : "Could not clear all saved jobs.");
      throw clearError;
    }
  }

  async function deleteAccount() {
    setError("");
    const supabase = createSupabaseClient();
    const { error: deleteError } = await supabase.functions.invoke("delete-account");
    if (deleteError) throw deleteError;
    await supabase.auth.signOut();
    window.location.href = "/signup";
  }

  async function saveDisplayName(name: string) {
    const supabase = createSupabaseClient();
    const { error: authError } = await supabase.auth.updateUser({ data: { full_name: name } });
    if (authError) throw authError;
    if (profileData.name !== name) {
      const response = await apiFetch("/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: { name } }),
      });
      if (!response.ok) throw new Error("Could not update candidate name.");
      setProfile((await response.json()) as ProfileResponse);
    }
  }

  function toggleSource(source: string) {
    setSelectedSources((current) =>
      current.includes(source) ? current.filter((item) => item !== source) : [...current, source],
    );
  }

  const profileData = profile?.profile ?? {};
  const contact = profile?.private_contact ?? {};
  const hasProfile = Boolean(profileData.name);
  const skills = useMemo(() => profileSkills(profileData), [profileData]);
  const roles = profileList(profileData, "target_roles");
  const locations = profileList(profileData, "locations");
  const languages = profileList(profileData, "languages");
  const completeness = profileCompleteness(profileData, contact);
  const visibleApplications = filterApplications(applications, {
    activeView,
    query: queueSearch,
    statusFilter,
    sourceFilter,
    sortKey,
  });
  const savedSourceOptions = sourceOptionsFromApplications(applications);
  const stats = queueStats(applications, warnings.length);

  return (
    <main className="appShell">
      <Sidebar
        activeView={activeView}
        completeness={completeness}
        hasProfile={hasProfile}
        onLogout={logout}
        profileName={String(profileData.name || "No active profile")}
        setActiveView={setActiveView}
        userEmail={userEmail}
      />

      <section className="workspace">
        <TopBar
          activeView={activeView}
          applicationCount={applications.length}
          completeness={completeness}
          isDiscovering={isDiscovering}
          lastUpdated={profile?.updated_at}
          onFindJobs={() => setActiveView("find")}
          onRefresh={loadAll}
        />

        {error ? <Alert tone="danger" title="Action failed" message={error} /> : null}
        {warnings.length ? <Alert tone="warning" title="Source notes" message={warnings.join(" ")} /> : null}

        {activeView === "profile" ? (
          <ProfileView
            completeness={completeness}
            contact={contact}
            hasProfile={hasProfile}
            isUploading={isUploading}
            languages={languages}
            locations={locations}
            profileData={profileData}
            roles={roles}
            skills={skills}
            sourceFilename={profile?.source_filename}
            updatedAt={profile?.updated_at}
            uploadResume={uploadResume}
            openDetails={() => setIsDetailsOpen(true)}
          />
        ) : null}

        {activeView === "find" ? (
          <FindJobsView
            applicationsCount={applications.length}
            cancelDiscovery={cancelDiscovery}
            completeness={completeness}
            discoveryOutcome={discoveryOutcome}
            discoverJobs={discoverJobs}
            hasProfile={hasProfile}
            isDiscovering={isDiscovering}
            location={location}
            locations={locations}
            onOpenProfile={() => setActiveView("profile")}
            postedWithin={postedWithin}
            profileData={profileData}
            query={query}
            roles={roles}
            selectedSources={selectedSources}
            setLocation={setLocation}
            setPostedWithin={setPostedWithin}
            setQuery={setQuery}
            setWorkMode={setWorkMode}
            showReviewQueue={() => setActiveView("review")}
            toggleSource={toggleSource}
            workMode={workMode}
          />
        ) : null}

        {activeView === "review" ? (
          <ReviewQueueView
            applications={visibleApplications}
            isLoading={isLoading}
            onFindJobs={() => setActiveView("find")}
            queueSearch={queueSearch}
            selectedId={selectedId}
            setJobDetails={setJobDetails}
            setPendingRemove={setPendingRemove}
            setQueueSearch={setQueueSearch}
            setSelectedId={setSelectedId}
            setSortKey={setSortKey}
            setSourceFilter={setSourceFilter}
            setStatusFilter={setStatusFilter}
            sourceOptions={savedSourceOptions}
            sortKey={sortKey}
            sourceFilter={sourceFilter}
            stats={stats}
            statusFilter={statusFilter}
            updateStatus={updateStatus}
          />
        ) : null}

        {activeView === "settings" ? (
          <SettingsView
            applications={applications}
            clearApplications={clearAllApplications}
            deleteAccount={deleteAccount}
            onOpenProfile={() => setActiveView("profile")}
            onPreferencesSaved={(preferences) => {
              setLocation(preferences.default_location);
              setPostedWithin(preferences.posted_within_days == null ? "any" : String(preferences.posted_within_days));
              setMinimumMatchScore(preferences.min_match_score);
              setResultSaveLimit(preferences.save_limit);
              setWorkMode(preferences.work_mode);
              setSelectedSources(preferences.default_sources);
            }}
            profileData={profileData}
            saveDisplayName={saveDisplayName}
            userEmail={userEmail}
            userProvider={userProvider}
          />
        ) : null}
      </section>

      {isDetailsOpen ? (
        <ProfileDetailsModal
          contact={contact}
          profile={profileData}
          sourceFilename={profile?.source_filename}
          updatedAt={profile?.updated_at}
          onClose={() => setIsDetailsOpen(false)}
        />
      ) : null}

      {pendingRemove ? (
        <ConfirmRemovePopover
          application={pendingRemove}
          onCancel={() => setPendingRemove(null)}
          onRemove={confirmRemove}
        />
      ) : null}

      {jobDetails ? (
        <JobDetailsModal
          application={jobDetails}
          onClose={() => setJobDetails(null)}
          updateStatus={updateStatus}
        />
      ) : null}
    </main>
  );
}

function Sidebar({
  activeView,
  completeness,
  hasProfile,
  onLogout,
  profileName,
  setActiveView,
  userEmail,
}: {
  activeView: View;
  completeness: number;
  hasProfile: boolean;
  onLogout: () => void;
  profileName: string;
  setActiveView: (view: View) => void;
  userEmail: string;
}) {
  const items: Array<[View, string, LucideIcon]> = [
    ["profile", "Profile", UserRound],
    ["find", "Find Jobs", Search],
    ["review", "Saved Jobs", LayoutDashboard],
    ["settings", "Settings", Settings],
  ];
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brandMark">J</div>
        <div>
          <strong>Job Copilot</strong>
          <span>Human review console</span>
        </div>
      </div>

      <nav className="sideNav" aria-label="Workspace navigation">
        {items.map(([view, label, Icon]) => (
          <button className={activeView === view ? "sideNavItem active" : "sideNavItem"} key={view} onClick={() => setActiveView(view)} type="button">
            <Icon size={18} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebarProfile">
        <span>{hasProfile ? "Profile ready" : "Profile needed"}</span>
        <strong>{profileName}</strong>
        {userEmail ? <small>{userEmail}</small> : null}
        <div className="miniProgress">
          <span style={{ width: `${completeness}%` }} />
        </div>
        <small>{completeness}% complete</small>
        <button className="logoutButton" onClick={onLogout} type="button">
          <LogOut size={15} />
          Logout
        </button>
      </div>
    </aside>
  );
}

function TopBar({
  activeView,
  applicationCount,
  completeness,
  isDiscovering,
  lastUpdated,
  onFindJobs,
  onRefresh,
}: {
  activeView: View;
  applicationCount: number;
  completeness: number;
  isDiscovering: boolean;
  lastUpdated?: string | null;
  onFindJobs: () => void;
  onRefresh: () => void;
}) {
  const title = activeView === "review" ? "Review Queue" : activeView === "find" ? "Find Jobs" : activeView === "profile" ? "Candidate Profile" : "Settings";
  const context =
    activeView === "review"
      ? "Review saved matches and decide what happens next."
      : activeView === "find"
          ? "Search selected sources, score jobs, and save useful matches"
          : activeView === "profile"
            ? "Upload a resume and confirm the matching signals"
            : "Local runtime, workflow rules, and matching guardrails";
  return (
    <header className="topBar">
      <div>
        <h1>{title}</h1>
        <p>{context}</p>
      </div>
      <div className="topBarActions">
        {activeView === "review" ? (
          <>
            <Badge tone="neutral">{applicationCount} saved jobs</Badge>
            <button className="iconButton" onClick={onRefresh} type="button" aria-label="Refresh saved jobs" title="Refresh saved jobs">
              <RefreshCw size={17} />
            </button>
          </>
        ) : (
          <>
            <Badge tone={completeness >= 80 ? "success" : "warning"}>Profile {completeness}% complete</Badge>
            <span className="syncText">
              <Clock3 size={14} />
              {lastUpdated ? `Updated ${formatDate(lastUpdated)}` : "Profile not updated yet"}
            </span>
          </>
        )}
        {activeView !== "find" && activeView !== "review" ? (
          <button className="primaryButton" onClick={onFindJobs} type="button">
            {isDiscovering ? <Loader2 className="spin" size={16} /> : <Search size={16} />}
            {isDiscovering ? "Searching..." : "Find Jobs"}
          </button>
        ) : null}
      </div>
    </header>
  );
}

function ProfileView({
  completeness,
  contact,
  hasProfile,
  isUploading,
  languages,
  locations,
  profileData,
  roles,
  skills,
  sourceFilename,
  updatedAt,
  uploadResume,
  openDetails,
}: {
  completeness: number;
  contact: Contact;
  hasProfile: boolean;
  isUploading: boolean;
  languages: string[];
  locations: string[];
  profileData: Record<string, unknown>;
  roles: string[];
  skills: string[];
  sourceFilename?: string | null;
  updatedAt?: string | null;
  uploadResume: (file: File | null) => void;
  openDetails: () => void;
}) {
  const profileTitle = hasProfile ? String(profileData.name) : "No resume uploaded yet";
  const summary = hasProfile
    ? String(profileData.summary ?? "Profile extracted from resume.")
    : "Upload a resume to extract skills, roles, experience, education, and location preferences.";
  const primaryRole = roles[0] || "Candidate profile";
  const experience = profileRecords(profileData, "experience");
  const education = profileRecords(profileData, "education");
  const fileType = sourceFilename?.includes(".") ? sourceFilename.split(".").pop()?.toUpperCase() ?? "Document" : "Document";

  return (
    <section className="profileWorkspace">
      <div className="panel profileHeroPanel">
        <div className="profileHeroMain">
          <div className="profileAvatar">{initials(profileTitle)}</div>
          <div>
            <p className="eyebrow">Active candidate profile</p>
            <h2>{profileTitle}</h2>
            <span className="profileSubtitle">{primaryRole}</span>
            <p>{summary}</p>
            <div className="profileHeroActions">
              <button className="secondaryButton" disabled={!hasProfile} onClick={openDetails} type="button">
                View full details
              </button>
              <label className="uploadInlineButton">
                {isUploading ? <Loader2 className="spin" size={16} /> : <Upload size={16} />}
                {isUploading ? "Extracting..." : hasProfile ? "Replace resume" : "Upload resume"}
                <input
                  accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
                  disabled={isUploading}
                  onChange={(event) => uploadResume(event.target.files?.[0] ?? null)}
                  type="file"
                />
              </label>
            </div>
          </div>
        </div>
        <aside className="profileHeroAside" aria-label="Profile readiness">
          <div className="readinessBand">
            <div>
              <span>Profile completeness</span>
              <strong>{completeness}%</strong>
            </div>
            <div className="readinessTrack" aria-label={`Profile completeness ${completeness}%`}>
              <span style={{ width: `${completeness}%` }} />
            </div>
            <p>{hasProfile ? "Ready for job matching" : "Upload a resume to activate matching"}</p>
          </div>
          <div className="profileMetaList">
            <div>
              <FileText size={16} />
              <span>Resume</span>
              <strong>{sourceFilename || "Not uploaded"}</strong>
            </div>
            <div>
              <Clock3 size={16} />
              <span>Last updated</span>
              <strong>{updatedAt ? formatDate(updatedAt) : "Not available"}</strong>
            </div>
          </div>
        </aside>
      </div>

      <div className="profileBodyGrid">
        <div className="panel profileSummaryPanel">
          <div className="panelHeader compact">
            <div>
              <p className="eyebrow">Candidate information</p>
              <h2>Contact and experience</h2>
            </div>
            <Badge tone={hasProfile ? "success" : "warning"}>{hasProfile ? "Profile ready" : "Resume needed"}</Badge>
          </div>
          <div className="infoGrid">
            <InfoTile icon={Mail} label="Email" value={contact.email || "Not found"} />
            <InfoTile icon={Phone} label="Phone" value={contact.phone || "Not found"} />
            <InfoTile icon={Linkedin} label="LinkedIn" value={contact.linkedin || "Not found"} />
            <InfoTile icon={MapPin} label="Location" value={contact.address || locations.join(", ") || "Not found"} />
            <InfoTile icon={BriefcaseBusiness} label="Experience" value={`${String(profileData.years_experience ?? 0)} years`} />
            <InfoTile icon={Globe} label="Website" value={contact.website || "Not found"} />
          </div>
        </div>

        <div className="panel profileSignalPanel">
          <div className="panelHeader compact">
            <div>
              <p className="eyebrow">Matching profile</p>
              <h2>Job matching signals</h2>
              <p className="panelDescription">These signals determine role, skill, and location fit.</p>
            </div>
            <CheckCircle2 size={18} />
          </div>
          <div className="signalGrid">
            <SignalCard label="Target roles" value={roles.length} text={roles.slice(0, 2).join(", ") || "Not added"} />
            <SignalCard label="Core skills" value={skills.length} text={skills.slice(0, 3).join(", ") || "Not added"} />
            <SignalCard label="Locations" value={locations.length} text={locations.slice(0, 2).join(", ") || "Not added"} />
            <SignalCard label="Languages" value={languages.length} text={languages.slice(0, 2).join(", ") || "Not added"} />
          </div>
          <ProfileSection title="Target roles" items={roles} />
          <ProfileSection title="Core skills" items={skills.slice(0, 28)} />
          <ProfileSection title="Preferred locations" items={locations} />
          <ProfileSection title="Languages" items={languages} />
        </div>
      </div>

      <div className="profileHistoryGrid">
        <section className="panel experiencePanel">
          <div className="panelHeader compact">
            <div>
              <p className="eyebrow">Career history</p>
              <h2>Experience</h2>
            </div>
            <BriefcaseBusiness size={18} />
          </div>
          {experience.length ? (
            <div className="experienceTimeline">
              {experience.map((item, index) => (
                <article className="experienceEntry" key={`${String(item.company || "company")}-${String(item.title || "role")}-${index}`}>
                  <span className="timelineDot" aria-hidden="true" />
                  <div className="experienceHeading">
                    <div>
                      <h3>{String(item.title || "Role")}</h3>
                      <strong>{String(item.company || "Company")}</strong>
                    </div>
                    <span>{String(item.dates || "Dates not provided")}</span>
                  </div>
                  {item.location ? <small>{String(item.location)}</small> : null}
                  {item.description ? <p>{String(item.description)}</p> : null}
                </article>
              ))}
            </div>
          ) : (
            <CompactEmpty text="Experience was not found in the uploaded resume." />
          )}
        </section>

        <aside className="profileDetailStack">
          <section className="panel educationPanel">
            <div className="panelHeader compact">
              <div>
                <p className="eyebrow">Academic background</p>
                <h2>Education</h2>
              </div>
              <GraduationCap size={18} />
            </div>
            {education.length ? (
              <div className="educationList">
                {education.map((item, index) => (
                  <article key={`${String(item.institution || "education")}-${index}`}>
                    <div>
                      <h3>{String(item.degree || "Qualification")}</h3>
                      <strong>{String(item.institution || "Institution")}</strong>
                    </div>
                    <span>{String(item.years || "")}</span>
                    {item.location ? <small>{String(item.location)}</small> : null}
                  </article>
                ))}
              </div>
            ) : (
              <CompactEmpty text="Education was not found in the uploaded resume." />
            )}
          </section>

          <section className="panel resumeMetadataPanel">
            <div className="panelHeader compact">
              <div>
                <p className="eyebrow">Source document</p>
                <h2>Resume</h2>
              </div>
              <FileText size={18} />
            </div>
            <dl className="resumeMetadata">
              <div><dt>File name</dt><dd>{sourceFilename || "Not uploaded"}</dd></div>
              <div><dt>File type</dt><dd>{sourceFilename ? fileType : "Not available"}</dd></div>
              <div><dt>Updated</dt><dd>{updatedAt ? formatDate(updatedAt) : "Not available"}</dd></div>
            </dl>
            <label className="reextractButton">
              {isUploading ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />}
              {isUploading ? "Processing..." : "Re-extract resume"}
              <input
                accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
                disabled={isUploading}
                onChange={(event) => uploadResume(event.target.files?.[0] ?? null)}
                type="file"
              />
            </label>
          </section>
        </aside>
      </div>
    </section>
  );
}

function FindJobsView({
  applicationsCount,
  cancelDiscovery,
  completeness,
  discoveryOutcome,
  discoverJobs,
  hasProfile,
  isDiscovering,
  location,
  locations,
  onOpenProfile,
  postedWithin,
  profileData,
  query,
  roles,
  selectedSources,
  setLocation,
  setPostedWithin,
  setQuery,
  setWorkMode,
  showReviewQueue,
  toggleSource,
  workMode,
}: {
  applicationsCount: number;
  cancelDiscovery: () => void;
  completeness: number;
  discoveryOutcome: DiscoveryOutcome | null;
  discoverJobs: () => void;
  hasProfile: boolean;
  isDiscovering: boolean;
  location: string;
  locations: string[];
  onOpenProfile: () => void;
  postedWithin: string;
  profileData: Record<string, unknown>;
  query: string;
  roles: string[];
  selectedSources: string[];
  setLocation: (value: string) => void;
  setPostedWithin: (value: string) => void;
  setQuery: (value: string) => void;
  setWorkMode: (value: StoredUserSettings["work_mode"]) => void;
  showReviewQueue: () => void;
  toggleSource: (source: string) => void;
  workMode: StoredUserSettings["work_mode"];
}) {
  const [advancedOpen, setAdvancedOpen] = useState(true);
  const skillCount = profileSkills(profileData).length;
  const experience = Number(profileData.years_experience ?? 0);
  const expectedSalary = String(profileData.salary_expected || "Not specified");
  const selectedSourceLabels = SOURCE_OPTIONS
    .filter(([source]) => selectedSources.includes(source))
    .map(([, label]) => label);

  return (
    <div className="findWorkspace">
      <section className="panel profileSearchPanel">
        <div className="profileSearchHeader">
          <div>
            <p className="eyebrow">Profile-driven search</p>
            <h2>{hasProfile ? `Find jobs matched to ${String(profileData.name || "your profile")}` : "Build your profile before searching"}</h2>
            <p>
              {hasProfile
                ? "Your resume defines the search direction. Every collected role is scored against these candidate signals before it reaches your review queue."
                : "Upload a resume so the system can determine suitable roles, skills, experience level, and locations."}
            </p>
          </div>
          <Badge tone={hasProfile ? "success" : "warning"}>{hasProfile ? `Profile ${completeness}% ready` : "Profile required"}</Badge>
        </div>

        {hasProfile ? (
          <div className="searchScopeGrid">
            <SearchScope label="Primary search" value={query || roles[0] || "Not set"} detail={`${roles.length} target role${roles.length === 1 ? "" : "s"}`} />
            <SearchScope label="Location" value={location || locations[0] || "Any location"} detail={`${locations.length} preferred location${locations.length === 1 ? "" : "s"}`} />
            <SearchScope label="Experience" value={`${experience} years`} detail="Used for seniority fit" />
            <SearchScope label="Skills" value={`${skillCount} skills`} detail="Used for match scoring" />
            <SearchScope label="Platforms" value={`${selectedSources.length} selected`} detail={selectedSourceLabels.slice(0, 2).join(", ") || "Select a source"} />
          </div>
        ) : null}

        <div className="searchActionBar">
          <div>
            <strong>{selectedSources.length} platforms selected</strong>
            <span>{selectedSourceLabels.slice(0, 4).join(", ")}{selectedSourceLabels.length > 4 ? ` +${selectedSourceLabels.length - 4}` : ""}</span>
          </div>
          <div className="searchActionButtons">
            {hasProfile ? (
              <button className="secondaryButton" onClick={() => setAdvancedOpen((current) => !current)} type="button" aria-expanded={advancedOpen}>
                <SlidersHorizontal size={16} />
                {advancedOpen ? "Hide search settings" : "Adjust search"}
              </button>
            ) : (
              <button className="secondaryButton" onClick={onOpenProfile} type="button">
                <UserRound size={16} />
                Open profile
              </button>
            )}
            <button
              className="primaryButton findMatchingButton"
              disabled={!hasProfile || isDiscovering || selectedSources.length === 0 || !query.trim()}
              onClick={discoverJobs}
              type="button"
            >
              {isDiscovering ? <Loader2 className="spin" size={16} /> : <Search size={16} />}
              {isDiscovering ? "Finding matches..." : "Find matching jobs"}
            </button>
          </div>
        </div>
      </section>

      {advancedOpen && hasProfile ? (
        <section className="panel searchAdjustPanel">
          <div className="panelHeader compact">
            <div>
              <p className="eyebrow">Search configuration</p>
              <h2>Refine the job search</h2>
              <p>Change the search scope when needed. Your complete profile remains the source of truth for scoring.</p>
            </div>
            <Badge tone="info">60+ match required</Badge>
          </div>

          <div className="searchConfigGrid">
            <label className="field">
              <span>Role</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label className="field">
              <span>Location</span>
              <input value={location} onChange={(event) => setLocation(event.target.value)} />
            </label>
            <label className="field">
              <span>Posted date</span>
              <select value={postedWithin} onChange={(event) => setPostedWithin(event.target.value)}>
                <option value="1">Last 24 hours</option>
                <option value="3">Last 3 days</option>
                <option value="7">Last 7 days</option>
                <option value="14">Last 14 days</option>
                <option value="30">Last 30 days</option>
                <option value="any">Any time</option>
              </select>
            </label>
            <div className="field workModeField">
              <span>Work mode</span>
              <div className="workModeControl" role="group" aria-label="Work mode preference">
                {[['any', 'Any'], ['onsite', 'On-site'], ['remote', 'Remote'], ['hybrid', 'Hybrid']].map(([value, label]) => (
                  <button
                    aria-pressed={workMode === value}
                    className={workMode === value ? "active" : ""}
                    key={value}
                    onClick={() => setWorkMode(value as StoredUserSettings["work_mode"])}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="searchPreference">
              <span>Experience</span>
              <strong>{experience ? `${experience}+ years` : "Open level"}</strong>
              <small>Read from candidate profile</small>
            </div>
            <div className="searchPreference">
              <span>Expected salary</span>
              <strong>{expectedSalary}</strong>
              <small>Used as a review preference</small>
            </div>
          </div>

          <div className="sourcePickerHeader">
            <div>
              <strong>Platforms</strong>
              <span>Select one or more public job sources.</span>
            </div>
            <Badge tone="neutral">{selectedSources.length} selected</Badge>
          </div>
          <div className="sourceGrid">
            {SOURCE_OPTIONS.map(([source, label, status]) => (
              <label className="sourceCheck" key={source}>
                <input checked={selectedSources.includes(source)} onChange={() => toggleSource(source)} type="checkbox" />
                <span>{label}</span>
                <small>{sourceAvailabilityLabel(status)}</small>
              </label>
            ))}
          </div>

          <div className="collectionNote">
            <span>Scans up to 50 roles</span>
            <span>Saves up to 10 matches</span>
            <span>Human approval always required</span>
          </div>
        </section>
      ) : null}

      {isDiscovering ? (
        <section className="panel discoveryProgressPanel" aria-live="polite">
          <div className="discoveryProgressHeader">
            <div className="discoveryProgressTitle">
              <span className="progressIcon"><Loader2 className="spin" size={18} /></span>
              <div>
                <p className="eyebrow">Discovery in progress</p>
                <h2>Finding matching jobs</h2>
                <p>Searching {selectedSources.length} selected platforms and scoring results against your profile.</p>
              </div>
            </div>
            <button className="secondaryButton" onClick={cancelDiscovery} type="button">
              <X size={16} />
              Cancel
            </button>
          </div>
          <div className="sourceProgressList">
            {selectedSourceLabels.map((source) => (
              <span key={source}><Loader2 className="spin" size={14} />{source}</span>
            ))}
          </div>
          <div className="discoveryActivityTrack"><span /></div>
          <div className="discoveryProgressFacts">
            <span>Up to 50 jobs scanned</span>
            <span>Minimum score 60%</span>
            <span>Top 10 saved for review</span>
          </div>
        </section>
      ) : null}

      {discoveryOutcome ? (
        <section className="panel discoveryCompletePanel" aria-live="polite">
          <div className="discoveryProgressTitle">
            <span className="progressIcon complete"><CheckCircle2 size={18} /></span>
            <div>
              <p className="eyebrow">Search complete</p>
              <h2>{discoveryOutcome.savedCount} new match{discoveryOutcome.savedCount === 1 ? "" : "es"} saved</h2>
              <p>Searched {discoveryOutcome.sourceCount} platforms. Your review queue now contains {applicationsCount} saved job{applicationsCount === 1 ? "" : "s"}.</p>
            </div>
          </div>
          <div className="completeActions">
            {discoveryOutcome.warningCount ? <Badge tone="warning">{discoveryOutcome.warningCount} source note{discoveryOutcome.warningCount === 1 ? "" : "s"}</Badge> : <Badge tone="success">Sources completed</Badge>}
            <button className="primaryButton" onClick={showReviewQueue} type="button">
              Review saved jobs
              <ChevronRight size={16} />
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

function sourceAvailabilityLabel(status: string) {
  if (status === "Available") return "Public search";
  if (status === "Config") return "Company board";
  return "May require manual review";
}

function SearchScope({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="searchScope">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

function ReviewQueueView({
  applications,
  isLoading,
  onFindJobs,
  queueSearch,
  selectedId,
  setJobDetails,
  setPendingRemove,
  setQueueSearch,
  setSelectedId,
  setSortKey,
  setSourceFilter,
  setStatusFilter,
  sourceOptions,
  sortKey,
  sourceFilter,
  stats,
  statusFilter,
  updateStatus,
}: {
  applications: Application[];
  isLoading: boolean;
  onFindJobs: () => void;
  queueSearch: string;
  selectedId: string;
  setJobDetails: (application: Application) => void;
  setPendingRemove: (application: Application) => void;
  setQueueSearch: (value: string) => void;
  setSelectedId: (value: string) => void;
  setSortKey: (value: string) => void;
  setSourceFilter: (value: string) => void;
  setStatusFilter: (value: "all" | Status) => void;
  sourceOptions: string[];
  sortKey: string;
  sourceFilter: string;
  stats: ReturnType<typeof queueStats>;
  statusFilter: "all" | Status;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const effectiveSelectedId = applications.some((application) => application.id === selectedId)
    ? selectedId
    : applications[0]?.id ?? "";
  const [page, setPage] = useState(1);
  const pageSize = 6;
  const pageCount = Math.max(1, Math.ceil(applications.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pagedApplications = applications.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setPage(1);
  }, [queueSearch, sourceFilter, statusFilter, sortKey]);

  return (
    <section className="reviewWorkspace queueOnly">
      <div className="queueColumn">
        <MetricStrip stats={stats} />
        <QueueToolbar
          queueSearch={queueSearch}
          setQueueSearch={setQueueSearch}
          setSortKey={setSortKey}
          setSourceFilter={setSourceFilter}
          setStatusFilter={setStatusFilter}
          sourceOptions={sourceOptions}
          sortKey={sortKey}
          sourceFilter={sourceFilter}
          statusFilter={statusFilter}
        />
        <div className="queueList panel">
          {isLoading ? <SkeletonRows /> : null}
          {!isLoading && applications.length ? (
            <>
              <div className="queueHeader" aria-hidden="true">
                <span>Job</span>
                <span>Match</span>
                <span>Status</span>
                <span>Posted</span>
                <span>Actions</span>
              </div>
              {pagedApplications.map((application) => (
                <JobQueueRow
                  application={application}
                  isSelected={application.id === effectiveSelectedId}
                  key={application.id}
                  onOpenDetails={setJobDetails}
                  onRemove={setPendingRemove}
                  onSelect={setSelectedId}
                  updateStatus={updateStatus}
                />
              ))}
              <QueuePagination
                page={safePage}
                pageCount={pageCount}
                pageSize={pageSize}
                setPage={setPage}
                total={applications.length}
              />
            </>
          ) : null}
          {!isLoading && !applications.length ? (
            <EmptyState
              title="No saved jobs yet"
              text="Run a focused search using your profile to collect scored roles from selected sources."
              primary="Find Jobs"
              onPrimary={onFindJobs}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}

function MetricStrip({ stats }: { stats: ReturnType<typeof queueStats> }) {
  return (
    <div className="metricStrip">
      <MetricCard label="Saved jobs" value={stats.saved} />
      <MetricCard label="Needs review" value={stats.needsReview} />
      <MetricCard label="Shortlisted" value={stats.shortlisted} />
      <MetricCard label="Applied" value={stats.applied} />
    </div>
  );
}

function QueueToolbar({
  queueSearch,
  setQueueSearch,
  setSortKey,
  setSourceFilter,
  setStatusFilter,
  sourceOptions,
  sortKey,
  sourceFilter,
  statusFilter,
}: {
  queueSearch: string;
  setQueueSearch: (value: string) => void;
  setSortKey: (value: string) => void;
  setSourceFilter: (value: string) => void;
  setStatusFilter: (value: "all" | Status) => void;
  sourceOptions: string[];
  sortKey: string;
  sourceFilter: string;
  statusFilter: "all" | Status;
}) {
  return (
    <div className="queueToolbar panel">
      <label className="searchField">
        <Search size={16} />
        <input placeholder="Search saved jobs" value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} />
      </label>
      <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "all" | Status)}>
        <option value="all">All statuses</option>
        <option value="shortlisted">Shortlisted</option>
        <option value="needs_review">Needs Review</option>
        <option value="applied">Applied</option>
        <option value="skipped">Skipped</option>
      </select>
      <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)}>
        <option value="all">All sources</option>
        {sourceOptions.map((source) => (
          <option key={source} value={source}>
            {source}
          </option>
        ))}
      </select>
      <select value={sortKey} onChange={(event) => setSortKey(event.target.value)}>
        <option value="score">Highest match</option>
        <option value="date">Newest posted</option>
        <option value="company">Company name</option>
      </select>
      <button
        className="secondaryButton"
        onClick={() => {
          setQueueSearch("");
          setStatusFilter("all");
          setSourceFilter("all");
          setSortKey("score");
        }}
        type="button"
      >
        <SlidersHorizontal size={15} />
        Clear filters
      </button>
    </div>
  );
}

function QueuePagination({
  page,
  pageCount,
  pageSize,
  setPage,
  total,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  setPage: (page: number) => void;
  total: number;
}) {
  const first = total ? (page - 1) * pageSize + 1 : 0;
  const last = Math.min(page * pageSize, total);
  return (
    <footer className="queuePagination">
      <span>Showing {first}-{last} of {total}</span>
      <div>
        <button disabled={page === 1} onClick={() => setPage(page - 1)} type="button">Previous</button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
          <button
            aria-current={number === page ? "page" : undefined}
            className={number === page ? "active" : ""}
            key={number}
            onClick={() => setPage(number)}
            type="button"
          >
            {number}
          </button>
        ))}
        <button disabled={page === pageCount} onClick={() => setPage(page + 1)} type="button">Next</button>
      </div>
    </footer>
  );
}

function JobQueueRow({
  application,
  isSelected,
  onOpenDetails,
  onRemove,
  onSelect,
  updateStatus,
}: {
  application: Application;
  isSelected: boolean;
  onOpenDetails: (application: Application) => void;
  onRemove: (application: Application) => void;
  onSelect: (applicationId: string) => void;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const score = scoreOf(application);
  return (
    <div
      className={isSelected ? "queueRow selected" : "queueRow"}
      onClick={() => onSelect(application.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(application.id);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="queueJobCell">
        <strong>{application.job.title || "Untitled role"}</strong>
        <div className="queueMetaLine">
          <span>{application.job.company || "Unknown company"}</span>
          <span>{application.job.location || "Unknown location"}</span>
          <PlatformBadge label={application.job.platform || "Other"} />
        </div>
      </div>
      <ScoreBadge score={score} />
      <select
        aria-label="Update status"
        className={`statusSelect ${application.status}`}
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => void updateStatus(application.id, event.target.value as Status)}
        value={application.status}
      >
        <option value="shortlisted">Shortlisted</option>
        <option value="needs_review">Needs Review</option>
        <option value="applied">Applied</option>
        <option value="skipped">Skipped</option>
      </select>
      <span className="postedAge">{application.job.posted_age || "Unknown"}</span>
      <div className="queueActions">
        {application.job.link ? (
          <a
            className="rowActionButton"
            href={application.job.link}
            onClick={(event) => event.stopPropagation()}
            rel="noreferrer"
            target="_blank"
          >
            Open job
            <ExternalLink size={14} />
          </a>
        ) : (
          <button className="rowActionButton" disabled type="button">Open job</button>
        )}
        <button
          className="rowActionButton"
          onClick={(event) => {
            event.stopPropagation();
            onSelect(application.id);
            onOpenDetails(application);
          }}
          type="button"
        >
          View details
        </button>
        <button
          className="iconDanger"
          onClick={(event) => {
            event.stopPropagation();
            onRemove(application);
          }}
          type="button"
          aria-label={`Remove ${application.job.title || "job"}`}
          title="Remove saved job"
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}

function JobDetailPanel({
  application,
  onRemove,
  updateStatus,
}: {
  application: Application | null;
  onRemove: (application: Application) => void;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  if (!application) {
    return (
      <aside className="detailPanel panel">
        <EmptyState title="Select a job" text="Choose a row to inspect match reasons and next actions." />
      </aside>
    );
  }

  const score = scoreOf(application);
  const matchedSkills = application.match.matched_skills ?? flattenGroups(application.match.matched_skill_groups);
  const missingSkills = application.match.missing_skills ?? [];
  const matchedRole = (application.match.matched_roles ?? [])[0] || "Inferred from description";

  return (
    <aside className="detailPanel panel">
      <div className="detailHeader">
        <div>
          <span>{application.id}</span>
          <h2>{application.job.title || "Untitled role"}</h2>
          <p>{application.job.company || "Unknown company"} · {application.job.location || "Unknown location"}</p>
        </div>
        <PlatformBadge label={application.job.platform || "Other"} />
      </div>

      <div className={`scoreBlock ${scoreTone(score)}`}>
        <span>Match score</span>
        <strong>{score}%</strong>
        <small>{scoreLabel(score)}</small>
      </div>

      <div className="evidenceList">
        <span>Matches role: {matchedRole}</span>
        <span>{matchedSkills.length} matched skills found</span>
        <span>Location: {application.job.location || "Not listed"}</span>
      </div>

      <section className="detailSection">
        <h3>Why recommended</h3>
        <p>{application.match.reason || "No recommendation reason returned yet."}</p>
      </section>

      <section className="detailSection">
        <h3>Matched skills</h3>
        <ChipList items={matchedSkills.slice(0, 18)} />
      </section>

      <section className="detailSection">
        <h3>Missing skills</h3>
        <ChipList items={missingSkills} neutral />
      </section>

      <div className="detailActions">
        <button className="primaryButton" onClick={() => void updateStatus(application.id, "shortlisted")} type="button">
          Shortlist
        </button>
        <button className="secondaryButton" onClick={() => void updateStatus(application.id, "needs_review")} type="button">
          Needs Review
        </button>
        <button className="secondaryButton" onClick={() => void updateStatus(application.id, "applied")} type="button">
          Mark Applied
        </button>
        <button className="ghostDanger" onClick={() => void updateStatus(application.id, "skipped")} type="button">
          Skip
        </button>
        <button className="ghostDanger" onClick={() => onRemove(application)} type="button">
          Remove
        </button>
        {application.job.link ? (
          <a className="secondaryButton" href={application.job.link} target="_blank" rel="noreferrer">
            <ExternalLink size={15} />
            Open Job Post
          </a>
        ) : null}
      </div>
    </aside>
  );
}

function JobDetailsModal({
  application,
  onClose,
  updateStatus,
}: {
  application: Application;
  onClose: () => void;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const score = scoreOf(application);
  const matchedSkills = application.match.matched_skills ?? flattenGroups(application.match.matched_skill_groups);
  const missingSkills = application.match.missing_skills ?? [];
  const matchedRole = (application.match.matched_roles ?? [])[0] || "Inferred from job description";
  const description = application.job.description || "The complete job description is available on the original job post.";

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="modalBackdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Job match details">
      <section className="jobDetailsDialog" onClick={(event) => event.stopPropagation()}>
        <header className="jobDialogHeader">
          <div>
            <div className="jobDialogTitleLine">
              <h2>{application.job.title || "Untitled role"}</h2>
              <ScoreBadge score={score} />
            </div>
            <p>
              {application.job.company || "Unknown company"} · {application.job.location || "Unknown location"}
              <PlatformBadge label={application.job.platform || "Other"} />
            </p>
          </div>
          <button className="modalClose" onClick={onClose} type="button" aria-label="Close job details">
            <X size={20} />
          </button>
        </header>

        <div className="jobDialogBody">
          <section className="matchReasonBlock">
            <div className="detailSectionTitle"><CheckCircle2 size={17} /><h3>Why it matches</h3></div>
            <p>{application.match.reason || "This role passed the profile matching threshold."}</p>
          </section>

          <dl className="jobMetadataGrid">
            <div><dt>Matched role</dt><dd>{matchedRole}</dd></div>
            <div><dt>Posted</dt><dd>{application.job.posted_age || "Unknown"}</dd></div>
            <div><dt>Location</dt><dd>{application.job.location || "Not listed"}</dd></div>
            <div><dt>Status</dt><dd><span className={`statusPill ${application.status}`}>{STATUS_LABELS[application.status]}</span></dd></div>
          </dl>

          <section className="jobDialogSection">
            <div className="detailSectionTitle"><CheckCircle2 size={17} /><h3>Matched skills</h3></div>
            <ChipList items={matchedSkills.slice(0, 18)} />
          </section>

          <section className="jobDialogSection">
            <div className="detailSectionTitle"><AlertTriangle size={17} /><h3>Missing skills</h3></div>
            <ChipList items={missingSkills.slice(0, 12)} danger />
          </section>

          <section className="jobDialogSection descriptionExcerpt">
            <div className="detailSectionTitle"><FileText size={17} /><h3>Job description</h3></div>
            <p>{description}</p>
          </section>
        </div>

        <footer className="jobDialogFooter">
          <button className="secondaryButton" onClick={() => void updateStatus(application.id, "needs_review")} type="button">Needs Review</button>
          <button className="primaryButton" onClick={() => void updateStatus(application.id, "shortlisted")} type="button">Shortlist</button>
          {application.job.link ? (
            <a className="secondaryButton" href={application.job.link} rel="noreferrer" target="_blank">
              Open job post
              <ExternalLink size={15} />
            </a>
          ) : null}
        </footer>
      </section>
    </div>
  );
}

type StoredUserSettings = {
  preferred_language: string;
  timezone: string;
  default_location: string;
  posted_within_days: number | null;
  min_match_score: number;
  save_limit: number;
  work_mode: "any" | "onsite" | "remote" | "hybrid";
  default_sources: string[];
};

function SettingsView({
  applications,
  clearApplications,
  deleteAccount,
  onOpenProfile,
  onPreferencesSaved,
  profileData,
  saveDisplayName,
  userEmail,
  userProvider,
}: {
  applications: Application[];
  clearApplications: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  onOpenProfile: () => void;
  onPreferencesSaved: (settings: StoredUserSettings) => void;
  profileData: Record<string, unknown>;
  saveDisplayName: (name: string) => Promise<void>;
  userEmail: string;
  userProvider: string;
}) {
  const initialLocation = profileList(profileData, "locations")[0] || "";
  const [displayName, setDisplayName] = useState(String(profileData.name || ""));
  const [settings, setSettings] = useState<StoredUserSettings>({
    preferred_language: "English",
    timezone: "Asia/Dubai",
    default_location: initialLocation,
    posted_within_days: 7,
    min_match_score: 60,
    save_limit: 10,
    work_mode: "any",
    default_sources: DEFAULT_SOURCES,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [confirmAction, setConfirmAction] = useState<"clear" | "delete" | null>(null);
  const [confirmationText, setConfirmationText] = useState("");
  const [isDestructiveActionRunning, setIsDestructiveActionRunning] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      const supabase = createSupabaseClient();
      const { data: userData } = await supabase.auth.getUser();
      if (!userData.user) return;
      const { data, error: settingsLoadError } = await supabase
        .from("user_settings")
        .select("preferred_language,timezone,default_location,posted_within_days,min_match_score,save_limit,work_mode,default_sources")
        .eq("user_id", userData.user.id)
        .maybeSingle();
      if (!active) return;
      if (settingsLoadError) {
        setSettingsError(settingsLoadError.message);
        return;
      }
      if (data) setSettings(data as StoredUserSettings);
      const authName = String(userData.user.user_metadata?.full_name || userData.user.user_metadata?.name || "");
      if (!displayName && authName) setDisplayName(authName);
    }
    void loadSettings();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!displayName && profileData.name) setDisplayName(String(profileData.name));
  }, [displayName, profileData]);

  function updateSetting<K extends keyof StoredUserSettings>(key: K, value: StoredUserSettings[K]) {
    setSaved(false);
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function toggleDefaultSource(source: string) {
    updateSetting(
      "default_sources",
      settings.default_sources.includes(source)
        ? settings.default_sources.filter((item) => item !== source)
        : [...settings.default_sources, source],
    );
  }

  async function saveSettings() {
    setIsSaving(true);
    setSettingsError("");
    setSaved(false);
    try {
      const supabase = createSupabaseClient();
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw userError || new Error("No authenticated user.");
      const { error: upsertError } = await supabase
        .from("user_settings")
        .upsert({ user_id: userData.user.id, ...settings }, { onConflict: "user_id" });
      if (upsertError) throw upsertError;
      await saveDisplayName(displayName.trim());
      onPreferencesSaved(settings);
      setSaved(true);
    } catch (saveError) {
      setSettingsError(saveError instanceof Error ? saveError.message : "Could not save settings.");
    } finally {
      setIsSaving(false);
    }
  }

  function exportData() {
    const data = JSON.stringify({ profile: profileData, settings, saved_jobs: applications }, null, 2);
    const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `job-copilot-data-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function runDestructiveAction() {
    if (!confirmAction) return;
    setIsDestructiveActionRunning(true);
    setSettingsError("");
    try {
      if (confirmAction === "clear") await clearApplications();
      else await deleteAccount();
      setConfirmAction(null);
      setConfirmationText("");
    } catch (actionError) {
      setSettingsError(actionError instanceof Error ? actionError.message : "The action could not be completed.");
    } finally {
      setIsDestructiveActionRunning(false);
    }
  }

  function scrollToSettingsSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section className="settingsWorkspace">
      <aside className="settingsNav panel" aria-label="Settings sections">
        <button className="active" onClick={() => scrollToSettingsSection("account-settings")} type="button"><UserRound size={17} />Account</button>
        <button onClick={() => scrollToSettingsSection("job-preferences")} type="button"><BriefcaseBusiness size={17} />Job preferences</button>
        <button onClick={() => scrollToSettingsSection("source-settings")} type="button"><Link2 size={17} />Sources</button>
        <button onClick={() => scrollToSettingsSection("privacy-settings")} type="button"><ShieldCheck size={17} />Privacy &amp; data</button>
        <button onClick={() => scrollToSettingsSection("security-settings")} type="button"><LockKeyhole size={17} />Security</button>
      </aside>

      <div className="settingsContent panel">
        <div className="settingsContentHeader">
          <div>
            <p className="eyebrow">Account settings</p>
            <h2>Account</h2>
            <p>Manage your identity, matching preferences, and personal data.</p>
          </div>
          {saved ? <span className="savedIndicator"><CheckCircle2 size={16} />Changes saved</span> : null}
        </div>

        {settingsError ? <Alert tone="danger" title="Settings action failed" message={settingsError} /> : null}

        <section className="settingsSection" id="account-settings">
          <div className="accountIdentityRow">
            <div className="settingsAvatar">{initials(displayName || userEmail)}</div>
            <div>
              <strong>{displayName || "Job seeker"}</strong>
              <span>{userEmail || "No email available"}</span>
              <Badge tone="neutral">{userProvider === "google" ? "Google account" : "Email account"}</Badge>
            </div>
            <button className="secondaryButton" onClick={onOpenProfile} type="button">Edit profile</button>
          </div>

          <div className="settingsFormGrid">
            <label className="field"><span>Full name</span><input value={displayName} onChange={(event) => { setSaved(false); setDisplayName(event.target.value); }} /></label>
            <label className="field"><span>Email address</span><input disabled value={userEmail} /><small>Managed by your sign-in provider</small></label>
            <label className="field"><span>Preferred language</span><select value={settings.preferred_language} onChange={(event) => updateSetting("preferred_language", event.target.value)}><option>English</option><option>Arabic</option><option>Turkish</option></select></label>
            <label className="field"><span>Time zone</span><select value={settings.timezone} onChange={(event) => updateSetting("timezone", event.target.value)}><option value="Asia/Dubai">Asia/Dubai</option><option value="Asia/Riyadh">Asia/Riyadh</option><option value="Asia/Amman">Asia/Amman</option><option value="UTC">UTC</option></select></label>
          </div>
        </section>

        <section className="settingsSection" id="job-preferences">
          <div className="settingsSectionHeader"><div><h3>Job search defaults</h3><p>Used to prefill every new discovery run.</p></div></div>
          <div className="settingsFormGrid">
            <label className="field"><span>Default location</span><input value={settings.default_location} onChange={(event) => updateSetting("default_location", event.target.value)} /></label>
            <label className="field"><span>Posted date</span><select value={settings.posted_within_days ?? "any"} onChange={(event) => updateSetting("posted_within_days", event.target.value === "any" ? null : Number(event.target.value))}><option value="1">Last 24 hours</option><option value="3">Last 3 days</option><option value="7">Last 7 days</option><option value="14">Last 14 days</option><option value="30">Last 30 days</option><option value="any">Any time</option></select></label>
            <label className="field"><span>Minimum match score</span><input max={100} min={0} type="number" value={settings.min_match_score} onChange={(event) => updateSetting("min_match_score", Number(event.target.value))} /></label>
            <label className="field"><span>Results to save</span><select value={settings.save_limit} onChange={(event) => updateSetting("save_limit", Number(event.target.value))}><option value="5">5 jobs</option><option value="10">10 jobs</option><option value="15">15 jobs</option><option value="20">20 jobs</option></select></label>
          </div>
          <div className="settingsControlRow">
            <span>Work mode</span>
            <div className="workModeControl">
              {[["any", "Any"], ["onsite", "On-site"], ["remote", "Remote"], ["hybrid", "Hybrid"]].map(([value, label]) => <button aria-pressed={settings.work_mode === value} className={settings.work_mode === value ? "active" : ""} key={value} onClick={() => updateSetting("work_mode", value as StoredUserSettings["work_mode"])} type="button">{label}</button>)}
            </div>
          </div>
        </section>

        <section className="settingsSection" id="source-settings">
          <div className="settingsSectionHeader"><div><h3>Default sources</h3><p>Select the platforms included when a new job search starts.</p></div><Badge tone="info">{settings.default_sources.length} selected</Badge></div>
          <div className="settingsSourceGrid">
            {SOURCE_OPTIONS.map(([source, label]) => <label key={source} className={settings.default_sources.includes(source) ? "selected" : ""}><input checked={settings.default_sources.includes(source)} onChange={() => toggleDefaultSource(source)} type="checkbox" /><span>{label}</span></label>)}
          </div>
        </section>

        <section className="settingsSection" id="privacy-settings">
          <div className="settingsSectionHeader"><div><h3>Privacy &amp; data</h3><p>Control data stored for your account.</p></div></div>
          <div className="privacyRows">
            <div><span className="privacyIcon success"><FileText size={17} /></span><div><strong>Resume files</strong><p>Deleted after profile extraction</p></div><Badge tone="success">Protected</Badge></div>
            <div><span className="privacyIcon info"><Database size={17} /></span><div><strong>Candidate profile</strong><p>Stored securely in your Supabase account</p></div><button className="secondaryButton" onClick={exportData} type="button"><Download size={15} />Export data</button></div>
            <div><span className="privacyIcon neutral"><BriefcaseBusiness size={17} /></span><div><strong>Saved jobs</strong><p>{applications.length} job{applications.length === 1 ? "" : "s"} currently stored</p></div><button className="secondaryButton" disabled={!applications.length} onClick={() => setConfirmAction("clear")} type="button">Clear saved jobs</button></div>
          </div>
        </section>

        <section className="settingsSection dangerZone" id="security-settings">
          <div><span className="privacyIcon danger"><Trash2 size={17} /></span><div><h3>Delete account</h3><p>Permanently delete your profile, preferences, and all saved jobs. This action cannot be undone.</p></div></div>
          <button className="dangerOutlineButton" onClick={() => setConfirmAction("delete")} type="button">Delete account</button>
        </section>

        <div className="settingsSaveBar">
          <span>Human approval remains required for every application.</span>
          <button className="primaryButton" disabled={isSaving || !displayName.trim()} onClick={() => void saveSettings()} type="button">{isSaving ? <Loader2 className="spin" size={16} /> : null}{isSaving ? "Saving..." : "Save changes"}</button>
        </div>
      </div>

      {confirmAction ? (
        <SettingsConfirmDialog
          action={confirmAction}
          confirmationText={confirmationText}
          isRunning={isDestructiveActionRunning}
          onCancel={() => { setConfirmAction(null); setConfirmationText(""); }}
          onChange={setConfirmationText}
          onConfirm={() => void runDestructiveAction()}
        />
      ) : null}
    </section>
  );
}

function SettingsConfirmDialog({
  action,
  confirmationText,
  isRunning,
  onCancel,
  onChange,
  onConfirm,
}: {
  action: "clear" | "delete";
  confirmationText: string;
  isRunning: boolean;
  onCancel: () => void;
  onChange: (value: string) => void;
  onConfirm: () => void;
}) {
  const deletingAccount = action === "delete";
  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) { if (event.key === "Escape" && !isRunning) onCancel(); }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isRunning, onCancel]);
  return (
    <div className="modalBackdrop" onClick={() => { if (!isRunning) onCancel(); }} role="dialog" aria-modal="true" aria-label={deletingAccount ? "Delete account confirmation" : "Clear saved jobs confirmation"}>
      <section className="settingsConfirmDialog" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <div><p className="eyebrow">Permanent action</p><h2>{deletingAccount ? "Delete your account?" : "Clear all saved jobs?"}</h2></div>
          <button className="modalClose" disabled={isRunning} onClick={onCancel} type="button" aria-label="Close confirmation"><X size={19} /></button>
        </div>
        <p>{deletingAccount ? "This permanently deletes your account, candidate profile, settings, and every saved job. This cannot be undone." : "Every saved job and its match result will be removed from your review queue. Your candidate profile will remain."}</p>
        {deletingAccount ? <label className="field"><span>Type DELETE to confirm</span><input autoFocus value={confirmationText} onChange={(event) => onChange(event.target.value)} placeholder="DELETE" /></label> : null}
        <div className="settingsConfirmActions">
          <button className="secondaryButton" disabled={isRunning} onClick={onCancel} type="button">Cancel</button>
          <button className="dangerButton" disabled={isRunning || (deletingAccount && confirmationText !== "DELETE")} onClick={onConfirm} type="button">{isRunning ? <Loader2 className="spin" size={16} /> : null}{isRunning ? "Working..." : deletingAccount ? "Delete account" : "Clear saved jobs"}</button>
        </div>
      </section>
    </div>
  );
}

function SignalCard({ label, value, text }: { label: string; value: number; text: string }) {
  return (
    <div className="signalCard">
      <span>{label}</span>
      <strong>{value}</strong>
      <p>{text}</p>
    </div>
  );
}

function ConfirmRemovePopover({
  application,
  onCancel,
  onRemove,
}: {
  application: Application;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="modalBackdrop" onClick={onCancel} role="dialog" aria-modal="true" aria-label="Remove job confirmation">
      <section className="confirmPopover" onClick={(event) => event.stopPropagation()}>
        <Trash2 size={20} />
        <h2>Remove this job from the queue?</h2>
        <p>{application.job.title || "This job"} will be removed from saved matches.</p>
        <div>
          <button className="secondaryButton" onClick={onCancel} type="button">
            Cancel
          </button>
          <button className="dangerButton" onClick={onRemove} type="button">
            Remove
          </button>
        </div>
      </section>
    </div>
  );
}

function Alert({ tone, title, message }: { tone: "warning" | "danger" | "info"; title: string; message: string }) {
  return (
    <div className={`alert ${tone}`}>
      <AlertTriangle size={18} />
      <div>
        <strong>{title}</strong>
        <span>{message}</span>
      </div>
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="metricCard">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Badge({ children, tone }: { children: React.ReactNode; tone: "success" | "warning" | "info" | "neutral" }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

function ScoreBadge({ score }: { score: number }) {
  return <span className={`scoreBadge ${scoreTone(score)}`}>{score}%</span>;
}

function PlatformBadge({ label }: { label: string }) {
  return <span className="platformBadge">{label}</span>;
}

function InfoTile({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="infoTile">
      <Icon size={17} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="infoRow">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ProfileSection({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="profileStrip">
      <strong>{title}</strong>
      <div className="chipLine">
        {items.length ? items.map((item) => <span key={item}>{item}</span>) : <em>Not extracted yet</em>}
      </div>
    </div>
  );
}

function EmptyState({ title, text, primary, onPrimary }: { title: string; text: string; primary?: string; onPrimary?: () => void }) {
  return (
    <div className="emptyState">
      <Search size={22} />
      <strong>{title}</strong>
      <span>{text}</span>
      {primary && onPrimary ? (
        <button className="primaryButton" onClick={onPrimary} type="button">
          {primary}
        </button>
      ) : null}
    </div>
  );
}

function CompactEmpty({ text }: { text: string }) {
  return <p className="compactEmpty">{text}</p>;
}

function SkeletonRows() {
  return (
    <div className="skeletonStack">
      {Array.from({ length: 5 }).map((_, index) => (
        <div className="skeletonRow" key={index} />
      ))}
    </div>
  );
}

function ProfileDetailsModal({
  contact,
  profile,
  sourceFilename,
  updatedAt,
  onClose,
}: {
  contact: Contact;
  profile: Record<string, unknown>;
  sourceFilename?: string | null;
  updatedAt?: string | null;
  onClose: () => void;
}) {
  return (
    <div className="modalBackdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Full profile details">
      <section className="profileModal" onClick={(event) => event.stopPropagation()}>
        <div className="modalHeader">
          <div>
            <p className="eyebrow">Full candidate profile</p>
            <h2>{String(profile.name || "Candidate")}</h2>
            <span>{sourceFilename || "Uploaded resume"} {updatedAt ? `- ${formatDate(updatedAt)}` : ""}</span>
          </div>
          <button className="modalClose" onClick={onClose} type="button" aria-label="Close details">
            <X size={20} />
          </button>
        </div>

        <div className="modalGrid">
          <DetailBlock title="Contact">
            <DetailLine icon={Mail} label="Email" value={contact.email} />
            <DetailLine icon={Phone} label="Phone" value={contact.phone} />
            <DetailLine icon={Linkedin} label="LinkedIn" value={contact.linkedin} />
            <DetailLine icon={Github} label="GitHub" value={contact.github} />
            <DetailLine icon={Globe} label="Website" value={contact.website} />
            <DetailLine icon={MapPin} label="Address" value={contact.address} />
          </DetailBlock>

          <DetailBlock title="Summary">
            <p>{String(profile.summary || "No summary extracted.")}</p>
          </DetailBlock>

          <DetailBlock title="Target roles">
            <ChipList items={profileList(profile, "target_roles")} />
          </DetailBlock>

          <DetailBlock title="Locations">
            <ChipList items={profileList(profile, "locations")} />
          </DetailBlock>

          <DetailBlock title="Skills" variant="wide">
            <ChipList items={profileSkills(profile)} />
          </DetailBlock>

          <DetailBlock title="Languages" variant="compact">
            <ChipList items={profileList(profile, "languages")} icon={Languages} compact />
          </DetailBlock>

          <DetailBlock title="Experience" variant="wide">
            <div className="modalRecordList">
              {profileRecords(profile, "experience").length ? profileRecords(profile, "experience").map((item, index) => (
                <article key={`${String(item.company || "experience")}-${index}`}>
                  <div><strong>{String(item.title || "Role")}</strong><span>{String(item.dates || "")}</span></div>
                  <p>{String(item.company || "Company")}{item.location ? ` · ${String(item.location)}` : ""}</p>
                  {item.description ? <small>{String(item.description)}</small> : null}
                </article>
              )) : <p className="mutedText">No experience extracted.</p>}
            </div>
          </DetailBlock>

          <DetailBlock title="Education" variant="wide">
            <div className="modalRecordList">
              {profileRecords(profile, "education").length ? profileRecords(profile, "education").map((item, index) => (
                <article key={`${String(item.institution || "education")}-${index}`}>
                  <div><strong>{String(item.degree || "Qualification")}</strong><span>{String(item.years || "")}</span></div>
                  <p>{String(item.institution || "Institution")}{item.location ? ` · ${String(item.location)}` : ""}</p>
                </article>
              )) : <p className="mutedText">No education extracted.</p>}
            </div>
          </DetailBlock>

          <DetailBlock title="Projects" variant="wide">
            <div className="modalRecordList">
              {profileRecords(profile, "projects").length ? profileRecords(profile, "projects").map((item, index) => (
                <article key={`${String(item.name || "project")}-${index}`}>
                  <strong>{String(item.name || "Project")}</strong>
                  {item.description ? <p>{String(item.description)}</p> : null}
                  <ChipList items={Array.isArray(item.technologies) ? item.technologies.map(String) : []} compact neutral />
                </article>
              )) : <p className="mutedText">No projects extracted.</p>}
            </div>
          </DetailBlock>
        </div>
      </section>
    </div>
  );
}

function DetailBlock({ title, children, variant }: { title: string; children: React.ReactNode; variant?: "wide" | "compact" }) {
  return (
    <section className={variant ? `detailBlock ${variant}` : "detailBlock"}>
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function DetailLine({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value?: string | null }) {
  return (
    <div className="detailLine">
      <Icon size={16} />
      <span>{label}</span>
      <strong>{value || "Not found"}</strong>
    </div>
  );
}

function ChipList({
  items,
  icon: Icon,
  compact = false,
  danger = false,
  neutral = false,
}: {
  items: string[];
  icon?: LucideIcon;
  compact?: boolean;
  danger?: boolean;
  neutral?: boolean;
}) {
  if (!items.length) return <p className="mutedText">Not extracted yet.</p>;
  return (
    <div className={`${compact ? "modalChips compactChips" : "modalChips"} ${neutral ? "neutralChips" : ""} ${danger ? "dangerChips" : ""}`}>
      {items.map((item) => (
        <span key={item}>{Icon ? <Icon size={13} /> : null}{item}</span>
      ))}
    </div>
  );
}

function filterApplications(
  applications: Application[],
  options: {
    activeView: View;
    query: string;
    statusFilter: "all" | Status;
    sourceFilter: string;
    sortKey: string;
  },
) {
  const query = options.query.trim().toLowerCase();
  return applications
    .filter((application) => {
      if (options.statusFilter !== "all" && application.status !== options.statusFilter) return false;
      if (options.sourceFilter !== "all" && (application.job.platform || "Other") !== options.sourceFilter) return false;
      if (!query) return true;
      const haystack = `${application.job.title ?? ""} ${application.job.company ?? ""} ${application.job.location ?? ""} ${application.job.platform ?? ""}`.toLowerCase();
      return haystack.includes(query);
    })
    .sort((a, b) => {
      if (options.sortKey === "company") return String(a.job.company || "").localeCompare(String(b.job.company || ""));
      if (options.sortKey === "date") return String(b.job.posted_at || b.job.posted_age || "").localeCompare(String(a.job.posted_at || a.job.posted_age || ""));
      return scoreOf(b) - scoreOf(a);
    });
}

function sourceOptionsFromApplications(applications: Application[]) {
  const counts = new Map<string, number>();
  for (const application of applications) {
    const platform = application.job.platform || "Other";
    counts.set(platform, (counts.get(platform) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([platform]) => platform);
}

function queueStats(applications: Application[], warningCount = 0) {
  return {
    saved: applications.length,
    needsReview: applications.filter((item) => item.status === "needs_review").length,
    shortlisted: applications.filter((item) => item.status === "shortlisted").length,
    applied: applications.filter((item) => item.status === "applied").length,
    warnings: warningCount,
  };
}

function profileCompleteness(profile: Record<string, unknown>, contact: Contact) {
  const checks = [
    Boolean(profile.name),
    Boolean(profile.summary),
    profileList(profile, "target_roles").length > 0,
    profileList(profile, "locations").length > 0,
    profileSkills(profile).length > 0,
    Number(profile.years_experience ?? 0) > 0,
    Boolean(contact.email || contact.phone || contact.linkedin),
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function profileList(profile: Record<string, unknown>, key: string) {
  const value = profile[key];
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

function profileRecords(profile: Record<string, unknown>, key: string): Record<string, unknown>[] {
  const value = profile[key];
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item));
}

function profileSkills(profile: Record<string, unknown>) {
  const flat = profileList(profile, "skills");
  const groups = profile.skill_groups;
  if (!groups || typeof groups !== "object" || Array.isArray(groups)) return flat;
  const grouped = Object.values(groups as Record<string, unknown>)
    .flatMap((value) => (Array.isArray(value) ? value.map(String) : []))
    .filter(Boolean);
  return Array.from(new Set([...flat, ...grouped]));
}

function initials(value: string) {
  const parts = value
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return "J";
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase()).join("");
}

function flattenGroups(groups?: Record<string, string[]>) {
  if (!groups) return [];
  return Array.from(new Set(Object.values(groups).flat()));
}

function scoreOf(application: Application) {
  return application.match.score ?? 0;
}

function scoreTone(score: number) {
  if (score >= 85) return "strong";
  if (score >= 70) return "good";
  if (score >= 50) return "possible";
  return "weak";
}

function scoreLabel(score: number) {
  if (score >= 85) return "Strong match";
  if (score >= 70) return "Good match";
  if (score >= 50) return "Possible match";
  return "Weak match";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function warningText(warning: string | { source?: string; message?: string; url?: string }) {
  if (typeof warning === "string") return warning;
  return `${warning.source ? `${warning.source}: ` : ""}${warning.message ?? "Source warning"}`;
}
