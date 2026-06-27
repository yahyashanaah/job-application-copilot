"use client";

import {
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  CircleGauge,
  Clock3,
  ExternalLink,
  FileText,
  Filter,
  LayoutDashboard,
  ListChecks,
  Loader2,
  MapPin,
  Moon,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserRound,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Status = "shortlisted" | "needs_review" | "applied" | "skipped";
type TabStatus = "all" | Status;
type AppView = "dashboard" | "profile" | "find" | "review" | "top" | "settings";
type SortKey = "score" | "title" | "company" | "status" | "platform";

type Application = {
  id: string;
  status: Status;
  job: {
    title?: string;
    company?: string;
    location?: string;
    platform?: string;
    link?: string;
    posted_age?: string;
    salary?: string;
  };
  match: {
    score?: number;
    matched_skills?: string[];
    missing_skills?: string[];
    matched_skill_groups?: Record<string, string[]>;
    matched_roles?: string[];
    reason?: string;
  };
};

type SourceKey =
  | "linkedin"
  | "naukrigulf"
  | "bayt"
  | "gulftalent"
  | "tanqeeb"
  | "wuzzuf"
  | "forasna"
  | "akhtaboot"
  | "indeed"
  | "greenhouse"
  | "lever"
  | "ashby";

type SourceWarning = string | { source?: string; message?: string; url?: string };

type DiscoveryResponse = {
  matches: Application[];
  warnings: SourceWarning[];
};

type ProfileResponse = {
  profile: Record<string, unknown>;
  source_filename?: string | null;
  updated_at?: string | null;
  fallback?: boolean;
  profile_required?: boolean;
  warnings?: string[];
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8001";

const tabs: Array<{ label: string; value: TabStatus }> = [
  { label: "All", value: "all" },
  { label: "Shortlisted", value: "shortlisted" },
  { label: "Needs Review", value: "needs_review" },
  { label: "Applied", value: "applied" },
  { label: "Skipped", value: "skipped" },
];

const statusCopy: Record<Status, string> = {
  shortlisted: "Shortlisted",
  needs_review: "Needs Review",
  applied: "Applied",
  skipped: "Skipped",
};

const statusIcons: Record<Status, LucideIcon> = {
  shortlisted: Star,
  needs_review: Clock3,
  applied: CheckCircle2,
  skipped: XCircle,
};

const gulfSources: SourceKey[] = [
  "linkedin",
  "naukrigulf",
  "bayt",
  "gulftalent",
  "tanqeeb",
  "wuzzuf",
  "forasna",
  "akhtaboot",
  "indeed",
];

const companyBoardSources: SourceKey[] = ["greenhouse", "lever", "ashby"];

const platformOptions: Array<{ label: string; value: SourceKey; group: "Gulf" | "Company" | "Global" }> = [
  { label: "LinkedIn", value: "linkedin", group: "Global" },
  { label: "NaukriGulf", value: "naukrigulf", group: "Gulf" },
  { label: "Bayt", value: "bayt", group: "Gulf" },
  { label: "GulfTalent", value: "gulftalent", group: "Gulf" },
  { label: "Tanqeeb", value: "tanqeeb", group: "Gulf" },
  { label: "Wuzzuf", value: "wuzzuf", group: "Gulf" },
  { label: "Forasna", value: "forasna", group: "Gulf" },
  { label: "Akhtaboot", value: "akhtaboot", group: "Gulf" },
  { label: "Indeed UAE", value: "indeed", group: "Gulf" },
  { label: "Greenhouse", value: "greenhouse", group: "Company" },
  { label: "Lever", value: "lever", group: "Company" },
  { label: "Ashby", value: "ashby", group: "Company" },
];

const postedOptions: Array<{ label: string; value: string }> = [
  { label: "Last 24 hours", value: "1" },
  { label: "Last 3 days", value: "3" },
  { label: "Last 7 days", value: "7" },
  { label: "Last 14 days", value: "14" },
  { label: "Last 30 days", value: "30" },
  { label: "Any time", value: "" },
];

const navigation: Array<{ label: string; view: AppView; icon: LucideIcon }> = [
  { label: "Dashboard", view: "dashboard", icon: LayoutDashboard },
  { label: "Candidate Profile", view: "profile", icon: UserRound },
  { label: "Find Jobs", view: "find", icon: Search },
  { label: "Review Queue", view: "review", icon: ListChecks },
  { label: "Top Matches", view: "top", icon: Star },
  { label: "Settings", view: "settings", icon: Settings },
];

export default function JobCopilotApp() {
  const [view, setView] = useState<AppView>("dashboard");
  const [applications, setApplications] = useState<Application[]>([]);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileJson, setProfileJson] = useState("");
  const [profileWarnings, setProfileWarnings] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<TabStatus>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sortKey, setSortKey] = useState<SortKey>("score");
  const [isLoading, setIsLoading] = useState(true);
  const [isUploadingProfile, setIsUploadingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("AI Engineer");
  const [location, setLocation] = useState("Dubai");
  const [selectedSources, setSelectedSources] = useState<SourceKey[]>(gulfSources);
  const [postedWithin, setPostedWithin] = useState("7");
  const [sourceWarnings, setSourceWarnings] = useState<SourceWarning[]>([]);
  const [lastSearchSummary, setLastSearchSummary] = useState("");

  async function loadApplications() {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load applications.");
      const payload = (await response.json()) as Application[];
      setApplications(payload);
      setSelectedId((current) => current || payload[0]?.id || "");
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load applications.");
    } finally {
      setIsLoading(false);
    }
  }

  async function loadProfile() {
    try {
      const response = await fetch(`${API_BASE}/profile`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not load profile.");
      const payload = (await response.json()) as ProfileResponse;
      setProfile(payload);
      setProfileJson(JSON.stringify(payload.profile, null, 2));
      setProfileWarnings(payload.warnings ?? []);
    } catch (profileError) {
      setError(profileError instanceof Error ? profileError.message : "Could not load profile.");
    }
  }

  useEffect(() => {
    loadApplications();
    loadProfile();
  }, []);

  const counts = useMemo(() => {
    return applications.reduce(
      (acc, application) => {
        acc.all += 1;
        acc[application.status] += 1;
        return acc;
      },
      { all: 0, shortlisted: 0, needs_review: 0, applied: 0, skipped: 0 },
    );
  }, [applications]);

  const filteredApplications = useMemo(() => {
    const filtered =
      activeTab === "all"
        ? applications
        : applications.filter((application) => application.status === activeTab);

    return filtered.slice().sort((a, b) => compareApplications(a, b, sortKey));
  }, [activeTab, applications, sortKey]);

  const topMatches = useMemo(() => {
    return applications
      .filter((application) => application.status !== "skipped")
      .slice()
      .sort((a, b) => scoreOf(b) - scoreOf(a))
      .slice(0, 10);
  }, [applications]);

  const selectedApplication =
    applications.find((application) => application.id === selectedId) ??
    filteredApplications[0] ??
    applications[0];

  const averageScore = useMemo(() => {
    const scored = applications.filter((application) => typeof application.match.score === "number");
    if (!scored.length) return 0;
    return Math.round(scored.reduce((sum, application) => sum + scoreOf(application), 0) / scored.length);
  }, [applications]);

  const completion = profileCompletion(profile);

  async function updateStatus(applicationId: string, status: Status) {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${applicationId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error("Could not update status.");
      const updated = (await response.json()) as Application;
      setApplications((current) =>
        current.map((application) => (application.id === applicationId ? updated : application)),
      );
      setSelectedId(updated.id);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update status.");
    }
  }

  async function bulkUpdateStatus(status: Status) {
    await Promise.all(selectedIds.map((applicationId) => updateStatus(applicationId, status)));
    setSelectedIds([]);
  }

  async function removeApplication(applicationId: string) {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${applicationId}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not remove job.");
      setApplications((current) => {
        const next = current.filter((application) => application.id !== applicationId);
        setSelectedId(next[0]?.id || "");
        return next;
      });
      setSelectedIds((current) => current.filter((id) => id !== applicationId));
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove job.");
    }
  }

  async function uploadResume(file: File | null) {
    if (!file) return;
    setError("");
    setProfileWarnings([]);
    setIsUploadingProfile(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const response = await fetch(`${API_BASE}/profile/resume`, {
        method: "POST",
        body: formData,
      });
      if (!response.ok) throw new Error("Could not upload resume.");
      const payload = (await response.json()) as ProfileResponse;
      setProfile(payload);
      setProfileJson(JSON.stringify(payload.profile, null, 2));
      setProfileWarnings(payload.warnings ?? []);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Could not upload resume.");
    } finally {
      setIsUploadingProfile(false);
    }
  }

  async function saveProfile() {
    setError("");
    setIsSavingProfile(true);
    try {
      const parsedProfile = JSON.parse(profileJson) as Record<string, unknown>;
      const response = await fetch(`${API_BASE}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: parsedProfile }),
      });
      if (!response.ok) throw new Error("Could not save profile.");
      const payload = (await response.json()) as ProfileResponse;
      setProfile(payload);
      setProfileJson(JSON.stringify(payload.profile, null, 2));
      setProfileWarnings([]);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save profile.");
    } finally {
      setIsSavingProfile(false);
    }
  }

  function toggleSource(source: SourceKey) {
    setSelectedSources((current) =>
      current.includes(source) ? current.filter((item) => item !== source) : [...current, source],
    );
  }

  async function discoverJobs() {
    setError("");
    setSourceWarnings([]);
    setIsDiscovering(true);
    const postedWithinDays = postedWithin ? Number(postedWithin) : null;
    try {
      const response = await fetch(`${API_BASE}/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          location,
          sources: selectedSources,
          raw_limit: 50,
          min_score: 60,
          save_limit: 10,
          top: 5,
          posted_within_days: postedWithinDays,
        }),
      });
      if (!response.ok) throw new Error("Could not discover jobs.");
      const payload = (await response.json()) as DiscoveryResponse;
      setSourceWarnings(payload.warnings ?? []);
      setLastSearchSummary(`${payload.matches.length} saved from ${selectedSources.length} sources`);
      await loadApplications();
      setSelectedId(payload.matches[0]?.id || selectedId);
      setView("review");
    } catch (discoverError) {
      setError(discoverError instanceof Error ? discoverError.message : "Could not discover jobs.");
    } finally {
      setIsDiscovering(false);
    }
  }

  function toggleSelected(applicationId: string) {
    setSelectedIds((current) =>
      current.includes(applicationId)
        ? current.filter((id) => id !== applicationId)
        : [...current, applicationId],
    );
  }

  function chooseJob(application: Application) {
    setSelectedId(application.id);
  }

  function moveSelection(direction: 1 | -1) {
    const currentIndex = filteredApplications.findIndex((application) => application.id === selectedId);
    const next = filteredApplications[currentIndex + direction];
    if (next) setSelectedId(next.id);
  }

  const appState = {
    applications,
    profile,
    profileJson,
    profileWarnings,
    counts,
    filteredApplications,
    topMatches,
    selectedApplication,
    averageScore,
    completion,
    activeTab,
    selectedIds,
    sortKey,
    isLoading,
    isUploadingProfile,
    isSavingProfile,
    isDiscovering,
    error,
    query,
    location,
    selectedSources,
    postedWithin,
    sourceWarnings,
    lastSearchSummary,
  };

  const actions = {
    setView,
    setProfileJson,
    setActiveTab,
    setSortKey,
    setQuery,
    setLocation,
    setPostedWithin,
    setSelectedSources,
    loadApplications,
    updateStatus,
    bulkUpdateStatus,
    removeApplication,
    uploadResume,
    saveProfile,
    toggleSource,
    discoverJobs,
    toggleSelected,
    chooseJob,
    moveSelection,
  };

  return (
    <main className="appShell">
      <Sidebar view={view} setView={setView} counts={counts} profile={profile} />
      <section className="appMain">
        <Topbar view={view} profile={profile} onRefresh={loadApplications} />
        {error ? <ErrorBanner message={error} /> : null}
        {view === "dashboard" ? <DashboardView state={appState} actions={actions} /> : null}
        {view === "profile" ? <ProfileView state={appState} actions={actions} /> : null}
        {view === "find" ? <FindJobsView state={appState} actions={actions} /> : null}
        {view === "review" ? <ReviewQueueView state={appState} actions={actions} mode="queue" /> : null}
        {view === "top" ? <ReviewQueueView state={appState} actions={actions} mode="top" /> : null}
        {view === "settings" ? <SettingsView state={appState} /> : null}
      </section>
    </main>
  );
}

type AppState = ReturnType<typeof useAppStateType>;
type AppActions = ReturnType<typeof useAppActionsType>;

function useAppStateType() {
  return {} as {
    applications: Application[];
    profile: ProfileResponse | null;
    profileJson: string;
    profileWarnings: string[];
    counts: Record<TabStatus, number>;
    filteredApplications: Application[];
    topMatches: Application[];
    selectedApplication?: Application;
    averageScore: number;
    completion: number;
    activeTab: TabStatus;
    selectedIds: string[];
    sortKey: SortKey;
    isLoading: boolean;
    isUploadingProfile: boolean;
    isSavingProfile: boolean;
    isDiscovering: boolean;
    error: string;
    query: string;
    location: string;
    selectedSources: SourceKey[];
    postedWithin: string;
    sourceWarnings: SourceWarning[];
    lastSearchSummary: string;
  };
}

function useAppActionsType() {
  return {} as {
    setView: (view: AppView) => void;
    setProfileJson: (value: string) => void;
    setActiveTab: (value: TabStatus) => void;
    setSortKey: (value: SortKey) => void;
    setQuery: (value: string) => void;
    setLocation: (value: string) => void;
    setPostedWithin: (value: string) => void;
    setSelectedSources: (value: SourceKey[]) => void;
    loadApplications: () => Promise<void>;
    updateStatus: (applicationId: string, status: Status) => Promise<void>;
    bulkUpdateStatus: (status: Status) => Promise<void>;
    removeApplication: (applicationId: string) => Promise<void>;
    uploadResume: (file: File | null) => Promise<void>;
    saveProfile: () => Promise<void>;
    toggleSource: (source: SourceKey) => void;
    discoverJobs: () => Promise<void>;
    toggleSelected: (applicationId: string) => void;
    chooseJob: (application: Application) => void;
    moveSelection: (direction: 1 | -1) => void;
  };
}

function Sidebar({
  view,
  setView,
  counts,
  profile,
}: {
  view: AppView;
  setView: (view: AppView) => void;
  counts: Record<TabStatus, number>;
  profile: ProfileResponse | null;
}) {
  return (
    <aside className="sidebar" aria-label="Application navigation">
      <div className="brand">
        <div className="brandMark">J</div>
        <div>
          <strong>Job Copilot</strong>
          <span>Human review pipeline</span>
        </div>
      </div>

      <nav className="sideNav">
        {navigation.map((item) => {
          const Icon = item.icon;
          return (
            <button
              className={view === item.view ? "sideNavItem activeSideNav" : "sideNavItem"}
              key={item.view}
              onClick={() => setView(item.view)}
              type="button"
            >
              <Icon size={17} />
              <span>{item.label}</span>
              {item.view === "review" ? <strong>{counts.needs_review}</strong> : null}
              {item.view === "top" ? <strong>{counts.shortlisted}</strong> : null}
            </button>
          );
        })}
      </nav>

      <div className="sidebarFooter">
        <div className="sidebarUser">
          <div className="avatar">{initials(profileName(profile))}</div>
          <div>
            <strong>{profileMissing(profile) ? "No profile" : profileName(profile)}</strong>
            <span>{profileMissing(profile) ? "Upload resume" : "Active profile"}</span>
          </div>
        </div>
        <button className="sideNavItem compact" type="button">
          <Moon size={16} />
          <span>Dark mode</span>
        </button>
        <span className="version">v0.1 local</span>
      </div>
    </aside>
  );
}

function Topbar({
  view,
  profile,
  onRefresh,
}: {
  view: AppView;
  profile: ProfileResponse | null;
  onRefresh: () => Promise<void>;
}) {
  const title = {
    dashboard: "Dashboard",
    profile: "Candidate Profile",
    find: "Find Jobs",
    review: "Review Queue",
    top: "Top Matches",
    settings: "Settings",
  }[view];

  const description = {
    dashboard: "Operational overview for resume, discovery, and application review.",
    profile: "Upload, inspect, and correct the matching profile.",
    find: "Search Gulf and Arab-region job sources with date and platform filters.",
    review: "Decide what to shortlist, skip, mark applied, or remove.",
    top: "Focus on the highest scoring jobs first.",
    settings: "Local runtime and workflow rules.",
  }[view];

  return (
    <header className="topbar">
      <div>
        <p className="eyebrow">Job Application Copilot</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="topbarActions">
        <span className="activeProfile">
          Active profile: <strong>{profileMissing(profile) ? "Not ready" : profileName(profile)}</strong>
        </span>
        <button className="iconButton" onClick={onRefresh} aria-label="Refresh jobs" type="button">
          <RefreshCw size={17} />
        </button>
      </div>
    </header>
  );
}

function DashboardView({ state, actions }: { state: AppState; actions: AppActions }) {
  return (
    <div className="pageStack">
      <section className="metricGrid">
        <MetricCard label="Profile Completion" value={`${state.completion}%`} icon={CircleGauge} accent="blue" />
        <MetricCard label="Jobs Found" value={state.counts.all} icon={Briefcase} accent="slate" />
        <MetricCard label="Needs Review" value={state.counts.needs_review} icon={Clock3} accent="amber" />
        <MetricCard label="Average Score" value={`${state.averageScore}/100`} icon={BarChart3} accent="emerald" />
        <MetricCard label="Shortlisted" value={state.counts.shortlisted} icon={Star} accent="amber" />
        <MetricCard label="Applied" value={state.counts.applied} icon={CheckCircle2} accent="emerald" />
      </section>

      <section className="dashboardGrid">
        <Panel className="nextActionPanel">
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Next action</p>
              <h2>{profileMissing(state.profile) ? "Upload your resume to begin" : "Review your strongest matches"}</h2>
            </div>
            <Sparkles size={20} />
          </div>
          <p className="panelText">
            {profileMissing(state.profile)
              ? "The matcher needs a structured candidate profile before discovery can recommend jobs."
              : state.counts.needs_review
                ? `${state.counts.needs_review} jobs need your decision. Start with the highest score and remove noise quickly.`
                : "Your queue is clean. Run discovery again when you want fresh postings."}
          </p>
          <div className="buttonRow">
            <button className="primaryButton" onClick={() => actions.setView(profileMissing(state.profile) ? "profile" : "review")} type="button">
              {profileMissing(state.profile) ? "Upload Resume" : "Open Review Queue"}
            </button>
            <button className="secondaryButton" onClick={() => actions.setView("find")} type="button">
              Find Jobs
            </button>
          </div>
        </Panel>

        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Platform health</p>
              <h2>Discovery sources</h2>
            </div>
            <ShieldCheck size={20} />
          </div>
          <div className="healthList">
            {platformOptions.slice(0, 8).map((source) => (
              <div className="healthRow" key={source.value}>
                <span>{source.label}</span>
              <PlatformBadge
                label={
                  source.group === "Company"
                    ? "Company board"
                    : source.group === "Global"
                      ? "Public jobs"
                      : "Public HTML"
                }
              />
              </div>
            ))}
          </div>
        </Panel>
      </section>

      <section className="dashboardGrid">
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">AI recommendations</p>
              <h2>Top matches</h2>
            </div>
            <button className="textButton" onClick={() => actions.setView("top")} type="button">
              View all
            </button>
          </div>
          <CompactJobList
            jobs={state.topMatches.slice(0, 5)}
            emptyTitle="No top matches yet"
            emptyText="Run discovery after uploading a resume."
            onSelect={(application) => {
              actions.chooseJob(application);
              actions.setView("top");
            }}
          />
        </Panel>

        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Recent activity</p>
              <h2>Pipeline status</h2>
            </div>
          </div>
          <div className="activityList">
            <Activity label="Resume profile" value={profileMissing(state.profile) ? "Waiting for upload" : `Updated ${formatDate(state.profile?.updated_at || "")}`} />
            <Activity label="Last search" value={state.lastSearchSummary || "No search in this session"} />
            <Activity label="Manual applied only" value="Auto-apply is disabled" />
            <Activity label="Review target" value="Top 5 to 10 jobs" />
          </div>
        </Panel>
      </section>
    </div>
  );
}

function ProfileView({ state, actions }: { state: AppState; actions: AppActions }) {
  const skillGroups = profileSkillGroups(state.profile);

  return (
    <div className="pageStack">
      <section className="profileLayout">
        <Panel className="resumeCard">
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Resume upload</p>
              <h2>Build the matching profile</h2>
            </div>
            <FileText size={20} />
          </div>
          <p className="panelText">
            Upload PDF, DOCX, DOC, PNG, JPG, or JPEG. The file is extracted, structured, saved locally, and removed after processing.
          </p>
          <label className="uploadButton">
            {state.isUploadingProfile ? <Loader2 className="spin" size={17} /> : <Upload size={17} />}
            {state.isUploadingProfile ? "Extracting resume..." : "Upload Resume"}
            <input
              accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
              disabled={state.isUploadingProfile}
              onChange={(event) => actions.uploadResume(event.target.files?.[0] ?? null)}
              type="file"
            />
          </label>
          <Progress value={state.completion} label="Profile completeness" />
          {state.profileWarnings.length ? <WarningList warnings={state.profileWarnings} /> : null}
        </Panel>

        <Panel className="profileSummaryCard">
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Profile summary</p>
              <h2>{profileMissing(state.profile) ? "No active profile" : profileName(state.profile)}</h2>
            </div>
            <UserRound size={20} />
          </div>
          <p className="panelText">
            {profileMissing(state.profile)
              ? "Upload a resume to create a fresh matching profile."
              : String(state.profile?.profile?.summary ?? "No profile summary yet.")}
          </p>
          <FieldGrid
            fields={[
              ["Experience", profileMissing(state.profile) ? "Not extracted" : `${String(state.profile?.profile?.years_experience ?? 0)} years`],
              ["Locations", profileList(state.profile, "locations").join(", ") || "Not set"],
              ["Notice", String(state.profile?.profile?.notice_period ?? "Not set")],
              ["Salary", String(state.profile?.profile?.salary_expected ?? "Not set")],
            ]}
          />
        </Panel>
      </section>

      <section className="profileLayout wide">
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Extracted fields</p>
              <h2>Skills, roles, and preferences</h2>
            </div>
          </div>
          <div className="profileSections">
            <ProfileSection title="Target roles" items={profileList(state.profile, "target_roles")} tone="blue" />
            <ProfileSection title="Preferred locations" items={profileList(state.profile, "locations")} tone="slate" />
            {Object.entries(skillGroups).map(([group, skills]) => (
              <ProfileSection key={group} title={group} items={skills} tone="emerald" />
            ))}
          </div>
        </Panel>

        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Manual correction</p>
              <h2>Editable JSON profile</h2>
            </div>
            <button className="secondaryButton" disabled={state.isSavingProfile} onClick={actions.saveProfile} type="button">
              <Save size={16} />
              {state.isSavingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
          <textarea
            className="jsonEditor"
            aria-label="Editable candidate profile JSON"
            value={state.profileJson}
            onChange={(event) => actions.setProfileJson(event.target.value)}
          />
        </Panel>
      </section>
    </div>
  );
}

function FindJobsView({ state, actions }: { state: AppState; actions: AppActions }) {
  const gulfSelected = gulfSources.every((source) => state.selectedSources.includes(source));
  const boardsSelected = companyBoardSources.every((source) => state.selectedSources.includes(source));

  return (
    <div className="pageStack">
      <Panel className="findPanel">
        <div className="panelHeader">
          <div>
            <p className="eyebrow">Real job discovery</p>
            <h2>Search Gulf and Arab-region jobs</h2>
          </div>
          <Search size={20} />
        </div>

        <div className="searchGrid">
          <label className="field">
            <span>Role or keywords</span>
            <input value={state.query} onChange={(event) => actions.setQuery(event.target.value)} />
          </label>
          <label className="field">
            <span>Location</span>
            <input value={state.location} onChange={(event) => actions.setLocation(event.target.value)} />
          </label>
          <label className="field">
            <span>Posted date</span>
            <select value={state.postedWithin} onChange={(event) => actions.setPostedWithin(event.target.value)}>
              {postedOptions.map((option) => (
                <option key={option.label} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="sourceToolbar">
          <div>
            <h3>Platforms</h3>
            <p>Select one or many sources. Blocked sources return warnings instead of fake results.</p>
          </div>
          <div className="buttonRow">
            <button
              className={gulfSelected ? "secondaryButton selected" : "secondaryButton"}
              onClick={() => actions.setSelectedSources(gulfSelected ? [] : gulfSources)}
              type="button"
            >
              Gulf sources
            </button>
            <button
              className={boardsSelected ? "secondaryButton selected" : "secondaryButton"}
              onClick={() => actions.setSelectedSources(boardsSelected ? [] : companyBoardSources)}
              type="button"
            >
              Company boards
            </button>
          </div>
        </div>

        <div className="sourceGrid">
          {platformOptions.map((option) => (
            <label className="sourceCheck" key={option.value}>
              <input
                checked={state.selectedSources.includes(option.value)}
                onChange={() => actions.toggleSource(option.value)}
                type="checkbox"
              />
              <span>{option.label}</span>
              <small>{option.group}</small>
            </label>
          ))}
        </div>

        {state.sourceWarnings.length ? <WarningList warnings={state.sourceWarnings.map(warningText)} /> : null}

        <div className="findFooter">
          <div>
            <strong>{state.selectedSources.length} sources selected</strong>
            <span>{state.postedWithin ? `Posted within ${state.postedWithin} days` : "Any posting date"}</span>
          </div>
          <button
            className="primaryButton"
            disabled={state.isDiscovering || !state.query.trim() || state.selectedSources.length === 0}
            onClick={actions.discoverJobs}
            type="button"
          >
            {state.isDiscovering ? <Loader2 className="spin" size={17} /> : <SlidersHorizontal size={17} />}
            {state.isDiscovering ? "Finding jobs..." : "Find Jobs"}
          </button>
        </div>
      </Panel>

      <section className="dashboardGrid">
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Search summary</p>
              <h2>What happens next</h2>
            </div>
          </div>
          <div className="activityList">
            <Activity label="Raw scan" value="Up to 50 public jobs" />
            <Activity label="Save threshold" value="60+ match score" />
            <Activity label="Saved queue" value="Maximum 10 jobs" />
            <Activity label="Auto apply" value="Never" />
          </div>
        </Panel>
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Latest result</p>
              <h2>{state.lastSearchSummary || "No search this session"}</h2>
            </div>
          </div>
          <CompactJobList jobs={state.topMatches.slice(0, 3)} emptyTitle="No saved jobs yet" emptyText="Run discovery to fill the review queue." onSelect={actions.chooseJob} />
        </Panel>
      </section>
    </div>
  );
}

function ReviewQueueView({
  state,
  actions,
  mode,
}: {
  state: AppState;
  actions: AppActions;
  mode: "queue" | "top";
}) {
  const jobs = mode === "top" ? state.topMatches : state.filteredApplications;

  return (
    <section className="reviewLayout">
      <div className="tablePane">
        <div className="panelHeader stickyHeader">
          <div>
            <p className="eyebrow">{mode === "top" ? "Highest score first" : "Review queue"}</p>
            <h2>{mode === "top" ? "Top matches" : "Jobs waiting for your decision"}</h2>
          </div>
          <Filter size={18} />
        </div>

        {mode === "queue" ? (
          <div className="tabs" role="tablist" aria-label="Filter applications by status">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                className={state.activeTab === tab.value ? "tab activeTab" : "tab"}
                onClick={() => actions.setActiveTab(tab.value)}
                type="button"
              >
                {tab.label}
                <span>{state.counts[tab.value]}</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="tableTools">
          <label>
            Sort
            <select value={state.sortKey} onChange={(event) => actions.setSortKey(event.target.value as SortKey)}>
              <option value="score">Score</option>
              <option value="title">Title</option>
              <option value="company">Company</option>
              <option value="status">Status</option>
              <option value="platform">Platform</option>
            </select>
          </label>
          <div className="bulkActions">
            <span>{state.selectedIds.length} selected</span>
            <button disabled={!state.selectedIds.length} onClick={() => actions.bulkUpdateStatus("shortlisted")} type="button">
              Shortlist
            </button>
            <button disabled={!state.selectedIds.length} onClick={() => actions.bulkUpdateStatus("skipped")} type="button">
              Skip
            </button>
          </div>
        </div>

        <div className="jobTable" role="table" aria-label="Job review table">
          <div className="jobTableHead" role="row">
            <span />
            <span>Job Title</span>
            <span>Company</span>
            <span>Location</span>
            <span>Platform</span>
            <span>Posted</span>
            <span>Score</span>
            <span>Status</span>
          </div>
          {state.isLoading ? <SkeletonRows /> : null}
          {!state.isLoading && jobs.length === 0 ? (
            <EmptyState title="No jobs here" text="Find jobs or change the status filter to continue reviewing." />
          ) : null}
          {jobs.map((application) => (
            <button
              className={state.selectedApplication?.id === application.id ? "jobTableRow selectedJobRow" : "jobTableRow"}
              key={application.id}
              onClick={() => actions.chooseJob(application)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") actions.moveSelection(1);
                if (event.key === "ArrowUp") actions.moveSelection(-1);
              }}
              role="row"
              type="button"
            >
              <span onClick={(event) => event.stopPropagation()}>
                <input
                  aria-label={`Select ${application.job.title || "job"}`}
                  checked={state.selectedIds.includes(application.id)}
                  onChange={() => actions.toggleSelected(application.id)}
                  type="checkbox"
                />
              </span>
              <strong>{application.job.title || "Untitled role"}</strong>
              <span>{application.job.company || "Unknown"}</span>
              <span>{application.job.location || "Unknown"}</span>
              <span><PlatformBadge label={application.job.platform || "Other"} /></span>
              <span>{application.job.posted_age || "Unknown"}</span>
              <span><ScoreBadge score={scoreOf(application)} /></span>
              <span><StatusBadge status={application.status} /></span>
            </button>
          ))}
        </div>
      </div>

      <aside className="detailPane">
        {state.selectedApplication ? (
          <JobDetailPanel
            application={state.selectedApplication}
            onRemove={actions.removeApplication}
            onUpdateStatus={actions.updateStatus}
          />
        ) : (
          <EmptyState title="Select a job" text="Choose a row to inspect recommendation details and take action." />
        )}
      </aside>
    </section>
  );
}

function SettingsView({ state }: { state: AppState }) {
  return (
    <div className="pageStack">
      <section className="dashboardGrid">
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Runtime</p>
              <h2>Local app settings</h2>
            </div>
            <Settings size={20} />
          </div>
          <FieldGrid
            fields={[
              ["API base", API_BASE],
              ["Storage", "Local SQLite"],
              ["Auto apply", "Disabled"],
              ["Active profile", profileMissing(state.profile) ? "Not ready" : profileName(state.profile)],
            ]}
          />
        </Panel>
        <Panel>
          <div className="panelHeader">
            <div>
              <p className="eyebrow">Workflow rules</p>
              <h2>Human approval stays required</h2>
            </div>
            <ShieldCheck size={20} />
          </div>
          <div className="activityList">
            <Activity label="85-100" value="Shortlisted by collector" />
            <Activity label="60-84" value="Needs review" />
            <Activity label="<60" value="Skipped/not saved by default" />
            <Activity label="Applied" value="Manual only" />
          </div>
        </Panel>
      </section>
    </div>
  );
}

function JobDetailPanel({
  application,
  onRemove,
  onUpdateStatus,
}: {
  application: Application;
  onRemove: (applicationId: string) => Promise<void>;
  onUpdateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const matchedGroups = application.match.matched_skill_groups ?? {};
  const matchedSkills = application.match.matched_skills ?? [];
  const missingSkills = application.match.missing_skills ?? [];

  return (
    <article className="details">
      <div className="detailsHeader">
        <div>
          <div className="detailMeta">
            <span>{application.id}</span>
            <StatusBadge status={application.status} />
            <PlatformBadge label={application.job.platform || "Other"} />
          </div>
          <h2>{application.job.title || "Untitled role"}</h2>
          <p>
            {application.job.company || "Unknown company"} · {application.job.location || "Unknown location"}
          </p>
        </div>
        <ScoreBadge score={scoreOf(application)} large />
      </div>

      <section className="recommendation">
        <div>
          <p className="eyebrow">AI recommendation</p>
          <h3>{scoreOf(application) >= 85 ? "Strong fit" : scoreOf(application) >= 60 ? "Worth reviewing" : "Low fit"}</h3>
        </div>
        <p>{application.match.reason || "No reason available."}</p>
      </section>

      <div className="actions" aria-label="Manual application status actions">
        <StatusAction label="Shortlist" status="shortlisted" currentStatus={application.status} applicationId={application.id} onUpdateStatus={onUpdateStatus} />
        <StatusAction label="Needs Review" status="needs_review" currentStatus={application.status} applicationId={application.id} onUpdateStatus={onUpdateStatus} />
        <StatusAction label="Mark Applied" status="applied" currentStatus={application.status} applicationId={application.id} onUpdateStatus={onUpdateStatus} />
        <StatusAction label="Skip" status="skipped" currentStatus={application.status} applicationId={application.id} onUpdateStatus={onUpdateStatus} />
        <button className="dangerButton" onClick={() => onRemove(application.id)} type="button">
          <Trash2 size={16} />
          Remove
        </button>
      </div>

      {application.job.link ? (
        <a className="jobLink" href={application.job.link} target="_blank" rel="noreferrer">
          <ExternalLink size={16} />
          Open job post
        </a>
      ) : null}

      <FieldGrid
        fields={[
          ["Platform", application.job.platform || "Other"],
          ["Posted", application.job.posted_age || "Unknown"],
          ["Salary", application.job.salary || "Not listed"],
          ["Matched role", (application.match.matched_roles ?? []).join(", ") || "Inferred from skills"],
        ]}
      />

      <section className="detailSection">
        <h3>Matched skill groups</h3>
        <div className="groupList">
          {Object.entries(matchedGroups).map(([group, skills]) => (
            <div key={group} className="skillGroup">
              <strong>{group}</strong>
              <span>{skills.join(", ")}</span>
            </div>
          ))}
          {Object.keys(matchedGroups).length === 0 ? <p className="muted">No matched groups returned.</p> : null}
        </div>
      </section>

      <section className="detailSection">
        <h3>Skill check</h3>
        <div className="chips">
          {matchedSkills.slice(0, 16).map((skill) => (
            <span className="chip positiveChip" key={skill}>
              {skill}
            </span>
          ))}
          {missingSkills.map((skill) => (
            <span className="chip warningChip" key={skill}>
              Missing: {skill}
            </span>
          ))}
          {!matchedSkills.length && !missingSkills.length ? <span className="muted">No skill details returned.</span> : null}
        </div>
      </section>
    </article>
  );
}

function StatusAction({
  label,
  status,
  currentStatus,
  applicationId,
  onUpdateStatus,
}: {
  label: string;
  status: Status;
  currentStatus: Status;
  applicationId: string;
  onUpdateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const Icon = statusIcons[status];
  return (
    <button
      className={currentStatus === status ? "actionButton activeAction" : "actionButton"}
      disabled={currentStatus === status}
      onClick={() => onUpdateStatus(applicationId, status)}
      type="button"
    >
      <Icon size={16} />
      {label}
    </button>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  accent: "blue" | "emerald" | "amber" | "slate";
}) {
  return (
    <div className={`metricCard ${accent}`}>
      <Icon size={18} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{children}</section>;
}

function StatusBadge({ status }: { status: Status }) {
  const Icon = statusIcons[status];
  return (
    <span className={`statusBadge ${status}`}>
      <Icon size={13} />
      {statusCopy[status]}
    </span>
  );
}

function ScoreBadge({ score, large = false }: { score: number; large?: boolean }) {
  return (
    <span className={large ? "scoreBadge largeScore" : "scoreBadge"}>
      <strong>{score}</strong>
      <small>/100</small>
    </span>
  );
}

function PlatformBadge({ label }: { label: string }) {
  return <span className="platformBadge">{label}</span>;
}

function Progress({ value, label }: { value: number; label: string }) {
  return (
    <div className="progressBlock">
      <div>
        <span>{label}</span>
        <strong>{value}%</strong>
      </div>
      <div className="progressTrack">
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

function WarningList({ warnings }: { warnings: string[] }) {
  return (
    <div className="warningList">
      {warnings.map((warning) => (
        <div className="warningItem" key={warning}>
          <AlertTriangle size={16} />
          <span>{warning}</span>
        </div>
      ))}
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="errorBanner">
      <AlertTriangle size={16} />
      {message}
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="emptyState">
      <Search size={18} />
      <strong>{title}</strong>
      <span>{text}</span>
    </div>
  );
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

function CompactJobList({
  jobs,
  emptyTitle,
  emptyText,
  onSelect,
}: {
  jobs: Application[];
  emptyTitle: string;
  emptyText: string;
  onSelect: (application: Application) => void;
}) {
  if (!jobs.length) return <EmptyState title={emptyTitle} text={emptyText} />;
  return (
    <div className="compactJobList">
      {jobs.map((application) => (
        <button className="compactJob" key={application.id} onClick={() => onSelect(application)} type="button">
          <ScoreBadge score={scoreOf(application)} />
          <span>
            <strong>{application.job.title || "Untitled role"}</strong>
            <small>{application.job.company || "Unknown"} · {application.job.location || "Unknown"}</small>
          </span>
          <StatusBadge status={application.status} />
        </button>
      ))}
    </div>
  );
}

function Activity({ label, value }: { label: string; value: string }) {
  return (
    <div className="activityRow">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function FieldGrid({ fields }: { fields: Array<[string, string]> }) {
  return (
    <dl className="fieldGrid">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProfileSection({
  title,
  items,
  tone,
}: {
  title: string;
  items: string[];
  tone: "blue" | "emerald" | "slate";
}) {
  return (
    <section className="profileSection">
      <h3>{title}</h3>
      <div className="chips">
        {items.length ? (
          items.slice(0, 18).map((item) => (
            <span className={`chip ${tone}Chip`} key={item}>
              {item}
            </span>
          ))
        ) : (
          <span className="muted">Not extracted yet</span>
        )}
      </div>
    </section>
  );
}

function compareApplications(a: Application, b: Application, sortKey: SortKey) {
  if (sortKey === "score") return scoreOf(b) - scoreOf(a);
  if (sortKey === "status") return a.status.localeCompare(b.status);
  const valueA = String(a.job[sortKey] ?? "");
  const valueB = String(b.job[sortKey] ?? "");
  return valueA.localeCompare(valueB);
}

function scoreOf(application: Application) {
  return application.match.score ?? 0;
}

function warningText(warning: SourceWarning) {
  if (typeof warning === "string") return warning;
  if (warning.source && warning.message) return `${warning.source}: ${warning.message}`;
  return warning.message || "Source warning";
}

function profileName(profile: ProfileResponse | null) {
  return String(profile?.profile?.name || "No active profile");
}

function profileMissing(profile: ProfileResponse | null) {
  return Boolean(profile?.fallback || profile?.profile_required || !profile?.profile?.name);
}

function profileList(profile: ProfileResponse | null, key: string) {
  const value = profile?.profile?.[key];
  return Array.isArray(value) ? value.map(String) : [];
}

function profileSkillGroups(profile: ProfileResponse | null) {
  const groups = profile?.profile?.skill_groups;
  if (!groups || typeof groups !== "object" || Array.isArray(groups)) return {};
  return Object.entries(groups as Record<string, unknown>).reduce<Record<string, string[]>>((acc, [key, value]) => {
    acc[key] = Array.isArray(value) ? value.map(String) : [];
    return acc;
  }, {});
}

function profileCompletion(profile: ProfileResponse | null) {
  if (profileMissing(profile)) return 0;
  const checks = [
    Boolean(profile?.profile?.name),
    Boolean(profile?.profile?.summary),
    profileList(profile, "target_roles").length > 0,
    profileList(profile, "locations").length > 0,
    Object.keys(profileSkillGroups(profile)).length > 0,
    Number(profile?.profile?.years_experience ?? 0) > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

function formatDate(value: string) {
  if (!value) return "unknown";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function initials(name: string) {
  const parts = name.split(" ").filter(Boolean);
  return (parts[0]?.[0] ?? "J") + (parts[1]?.[0] ?? "");
}
