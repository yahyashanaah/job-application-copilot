"use client";

import type { LucideIcon } from "lucide-react";
import {
  AlertTriangle,
  BriefcaseBusiness,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  Github,
  Globe,
  Languages,
  LayoutDashboard,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Search,
  Settings,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type View = "profile" | "find" | "review" | "top" | "settings";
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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

const SOURCE_OPTIONS = [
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

const DEFAULT_SOURCES = ["naukrigulf", "bayt", "gulftalent", "indeed"];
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
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [pendingRemove, setPendingRemove] = useState<Application | null>(null);
  const [query, setQuery] = useState("AI Engineer");
  const [location, setLocation] = useState("Dubai");
  const [postedWithin, setPostedWithin] = useState("7");
  const [selectedSources, setSelectedSources] = useState<string[]>(DEFAULT_SOURCES);
  const [queueSearch, setQueueSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Status>("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [sortKey, setSortKey] = useState("score");

  useEffect(() => {
    void loadAll();
  }, []);

  useEffect(() => {
    if (!selectedId && applications.length) {
      setSelectedId(applications[0].id);
    }
  }, [applications, selectedId]);

  async function loadAll() {
    setIsLoading(true);
    await Promise.all([loadProfile(), loadApplications()]);
    setIsLoading(false);
  }

  async function loadProfile() {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/profile`, { cache: "no-store" });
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
      const response = await fetch(`${API_BASE}/applications`, { cache: "no-store" });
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
      const response = await fetch(`${API_BASE}/profile/resume`, {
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
    setIsDiscovering(true);
    try {
      const response = await fetch(`${API_BASE}/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          location,
          sources: selectedSources,
          posted_within_days: postedWithin === "any" ? null : Number(postedWithin),
        }),
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not discover jobs.");
      const payload = (await response.json()) as DiscoverResponse;
      setWarnings((payload.warnings ?? []).map(warningText));
      await loadApplications();
      setActiveView("review");
    } catch (discoverError) {
      setError(discoverError instanceof Error ? discoverError.message : "Could not discover jobs.");
    } finally {
      setIsDiscovering(false);
    }
  }

  async function updateStatus(applicationId: string, status: Status) {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${applicationId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw new Error((await response.text()) || "Could not update status.");
      const updated = (await response.json()) as Application;
      setApplications((current) => current.map((item) => (item.id === applicationId ? updated : item)));
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : "Could not update status.");
    }
  }

  async function confirmRemove() {
    if (!pendingRemove) return;
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${pendingRemove.id}`, {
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
  const selectedApplication = applications.find((item) => item.id === selectedId) ?? applications[0] ?? null;
  const visibleApplications = filterApplications(applications, {
    activeView,
    query: queueSearch,
    statusFilter,
    sourceFilter,
    sortKey,
  });
  const stats = queueStats(applications);

  return (
    <main className="appShell">
      <Sidebar
        activeView={activeView}
        completeness={completeness}
        hasProfile={hasProfile}
        profileName={String(profileData.name || "No active profile")}
        setActiveView={setActiveView}
      />

      <section className="workspace">
        <TopBar
          activeView={activeView}
          applicationCount={applications.length}
          completeness={completeness}
          isDiscovering={isDiscovering}
          lastUpdated={profile?.updated_at}
          onFindJobs={() => setActiveView("find")}
        />

        {error ? <Alert tone="danger" title="Action failed" message={error} /> : null}
        {warnings.length ? <Alert tone="warning" title="Source notes" message={warnings.join(" ")} /> : null}

        {activeView === "profile" ? (
          <ProfileView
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
            discoverJobs={discoverJobs}
            isDiscovering={isDiscovering}
            location={location}
            postedWithin={postedWithin}
            query={query}
            selectedSources={selectedSources}
            setLocation={setLocation}
            setPostedWithin={setPostedWithin}
            setQuery={setQuery}
            toggleSource={toggleSource}
          />
        ) : null}

        {activeView === "review" || activeView === "top" ? (
          <ReviewQueueView
            activeView={activeView}
            applications={visibleApplications}
            isLoading={isLoading}
            queueSearch={queueSearch}
            selectedApplication={selectedApplication}
            selectedId={selectedId}
            setActiveView={setActiveView}
            setPendingRemove={setPendingRemove}
            setQueueSearch={setQueueSearch}
            setSelectedId={setSelectedId}
            setSortKey={setSortKey}
            setSourceFilter={setSourceFilter}
            setStatusFilter={setStatusFilter}
            sortKey={sortKey}
            sourceFilter={sourceFilter}
            stats={stats}
            statusFilter={statusFilter}
            updateStatus={updateStatus}
          />
        ) : null}

        {activeView === "settings" ? (
          <SettingsView apiBase={API_BASE} completeness={completeness} hasProfile={hasProfile} />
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
    </main>
  );
}

function Sidebar({
  activeView,
  completeness,
  hasProfile,
  profileName,
  setActiveView,
}: {
  activeView: View;
  completeness: number;
  hasProfile: boolean;
  profileName: string;
  setActiveView: (view: View) => void;
}) {
  const items: Array<[View, string, LucideIcon]> = [
    ["profile", "Profile", UserRound],
    ["find", "Find Jobs", Search],
    ["review", "Review Queue", LayoutDashboard],
    ["top", "Top Matches", Star],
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
        <div className="miniProgress">
          <span style={{ width: `${completeness}%` }} />
        </div>
        <small>{completeness}% complete</small>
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
}: {
  activeView: View;
  applicationCount: number;
  completeness: number;
  isDiscovering: boolean;
  lastUpdated?: string | null;
  onFindJobs: () => void;
}) {
  const title = activeView === "review" ? "Review Queue" : activeView === "top" ? "Top Matches" : activeView === "find" ? "Find Jobs" : activeView === "profile" ? "Candidate Profile" : "Settings";
  const context = activeView === "review" || activeView === "top" ? `${applicationCount} jobs ready for review` : "Keep profile, discovery, and review controls aligned.";
  return (
    <header className="topBar">
      <div>
        <h1>{title}</h1>
        <p>{context}</p>
      </div>
      <div className="topBarActions">
        <Badge tone={completeness >= 80 ? "success" : "warning"}>Profile {completeness}% complete</Badge>
        <span className="syncText">
          <Clock3 size={14} />
          {lastUpdated ? `Updated ${formatDate(lastUpdated)}` : "No extraction yet"}
        </span>
        <button className="primaryButton" onClick={onFindJobs} type="button">
          {isDiscovering ? <Loader2 className="spin" size={16} /> : <Search size={16} />}
          {isDiscovering ? "Searching..." : "Find Jobs"}
        </button>
      </div>
    </header>
  );
}

function ProfileView({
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
  return (
    <section className="profileGrid">
      <div className="panel uploadPanel">
        <div className="panelHeader compact">
          <div>
            <p className="eyebrow">Resume source</p>
            <h2>Build matching profile</h2>
          </div>
          <FileText size={18} />
        </div>
        <label className="dropZone">
          {isUploading ? <Loader2 className="spin" size={28} /> : <Upload size={28} />}
          <strong>{isUploading ? "Extracting..." : "Upload resume"}</strong>
          <span>PDF, DOCX, PNG, JPG, or JPEG.</span>
          <input
            accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
            disabled={isUploading}
            onChange={(event) => uploadResume(event.target.files?.[0] ?? null)}
            type="file"
          />
        </label>
        <div className="statusList">
          <InfoRow label="Active resume" value={sourceFilename || "No file uploaded"} />
          <InfoRow label="Last extracted" value={updatedAt ? formatDate(updatedAt) : "Not extracted"} />
          <InfoRow label="Extraction state" value={hasProfile ? "Complete" : "Upload required"} />
        </div>
      </div>

      <div className="panel">
        <div className="panelHeader">
          <div>
            <p className="eyebrow">Active candidate profile</p>
            <h2>{hasProfile ? String(profileData.name) : "No resume uploaded yet"}</h2>
            <p>{hasProfile ? String(profileData.summary ?? "Profile extracted from resume.") : "Upload a resume to extract skills, roles, experience, and location preferences."}</p>
          </div>
          <button className="secondaryButton" disabled={!hasProfile} onClick={openDetails} type="button">
            View full details
          </button>
        </div>
        <div className="infoGrid">
          <InfoTile icon={Mail} label="Email" value={contact.email || "Not found"} />
          <InfoTile icon={Phone} label="Phone" value={contact.phone || "Not found"} />
          <InfoTile icon={Linkedin} label="LinkedIn" value={contact.linkedin || "Not found"} />
          <InfoTile icon={MapPin} label="Location" value={contact.address || locations.join(", ") || "Not found"} />
          <InfoTile icon={BriefcaseBusiness} label="Experience" value={`${String(profileData.years_experience ?? 0)} years`} />
          <InfoTile icon={Globe} label="Website" value={contact.website || "Not found"} />
        </div>
        <ProfileSection title="Target roles" items={roles} />
        <ProfileSection title="Core skills" items={skills.slice(0, 24)} />
        <ProfileSection title="Languages" items={languages} />
      </div>
    </section>
  );
}

function FindJobsView({
  discoverJobs,
  isDiscovering,
  location,
  postedWithin,
  query,
  selectedSources,
  setLocation,
  setPostedWithin,
  setQuery,
  toggleSource,
}: {
  discoverJobs: () => void;
  isDiscovering: boolean;
  location: string;
  postedWithin: string;
  query: string;
  selectedSources: string[];
  setLocation: (value: string) => void;
  setPostedWithin: (value: string) => void;
  setQuery: (value: string) => void;
  toggleSource: (source: string) => void;
}) {
  return (
    <div className="pageStack">
      <section className="panel">
        <div className="panelHeader">
          <div>
            <p className="eyebrow">Controlled discovery</p>
            <h2>Search Gulf and Arab-region jobs</h2>
            <p>Collect jobs from selected public sources, score them against the active profile, and save only useful matches.</p>
          </div>
          <button className="primaryButton" disabled={isDiscovering || selectedSources.length === 0} onClick={discoverJobs} type="button">
            {isDiscovering ? <Loader2 className="spin" size={16} /> : <Search size={16} />}
            {isDiscovering ? "Searching..." : "Find Jobs"}
          </button>
        </div>

        <div className="searchGrid">
          <label className="field">
            <span>Role / query</span>
            <input value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="field">
            <span>Location</span>
            <input value={location} onChange={(event) => setLocation(event.target.value)} />
          </label>
          <label className="field">
            <span>Posted</span>
            <select value={postedWithin} onChange={(event) => setPostedWithin(event.target.value)}>
              <option value="1">Last 24 hours</option>
              <option value="3">Last 3 days</option>
              <option value="7">Last 7 days</option>
              <option value="14">Last 14 days</option>
              <option value="30">Last 30 days</option>
              <option value="any">Any time</option>
            </select>
          </label>
        </div>
      </section>

      <section className="panel">
        <div className="panelHeader compact">
          <div>
            <p className="eyebrow">Sources</p>
            <h2>Choose platforms</h2>
          </div>
          <Badge tone="info">{selectedSources.length} selected</Badge>
        </div>
        <div className="sourceGrid">
          {SOURCE_OPTIONS.map(([source, label, status]) => (
            <label className="sourceCheck" key={source}>
              <input checked={selectedSources.includes(source)} onChange={() => toggleSource(source)} type="checkbox" />
              <span>{label}</span>
              <small>{status}</small>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}

function ReviewQueueView({
  activeView,
  applications,
  isLoading,
  queueSearch,
  selectedApplication,
  selectedId,
  setActiveView,
  setPendingRemove,
  setQueueSearch,
  setSelectedId,
  setSortKey,
  setSourceFilter,
  setStatusFilter,
  sortKey,
  sourceFilter,
  stats,
  statusFilter,
  updateStatus,
}: {
  activeView: View;
  applications: Application[];
  isLoading: boolean;
  queueSearch: string;
  selectedApplication: Application | null;
  selectedId: string;
  setActiveView: (view: View) => void;
  setPendingRemove: (application: Application) => void;
  setQueueSearch: (value: string) => void;
  setSelectedId: (value: string) => void;
  setSortKey: (value: string) => void;
  setSourceFilter: (value: string) => void;
  setStatusFilter: (value: "all" | Status) => void;
  sortKey: string;
  sourceFilter: string;
  stats: ReturnType<typeof queueStats>;
  statusFilter: "all" | Status;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  return (
    <section className="reviewWorkspace">
      <div className="queueColumn">
        <MetricStrip stats={stats} />
        <QueueToolbar
          queueSearch={queueSearch}
          setActiveView={setActiveView}
          setQueueSearch={setQueueSearch}
          setSortKey={setSortKey}
          setSourceFilter={setSourceFilter}
          setStatusFilter={setStatusFilter}
          sortKey={sortKey}
          sourceFilter={sourceFilter}
          statusFilter={statusFilter}
        />
        <div className="queueList panel">
          {isLoading ? <SkeletonRows /> : null}
          {!isLoading && applications.length ? (
            applications.map((application) => (
              <JobQueueRow
                application={application}
                isSelected={application.id === selectedId}
                key={application.id}
                onRemove={setPendingRemove}
                onSelect={setSelectedId}
                updateStatus={updateStatus}
              />
            ))
          ) : null}
          {!isLoading && !applications.length ? (
            <EmptyState
              title={activeView === "top" ? "No strong matches yet" : "No jobs in your review queue yet"}
              text="Run a focused search using your profile to collect scored roles from selected sources."
              primary="Find Jobs"
              onPrimary={() => setActiveView("find")}
            />
          ) : null}
        </div>
      </div>

      <JobDetailPanel application={selectedApplication} onRemove={setPendingRemove} updateStatus={updateStatus} />
    </section>
  );
}

function MetricStrip({ stats }: { stats: ReturnType<typeof queueStats> }) {
  return (
    <div className="metricStrip">
      <MetricCard label="Top matches" value={stats.top} />
      <MetricCard label="Needs review" value={stats.needsReview} />
      <MetricCard label="Shortlisted" value={stats.shortlisted} />
      <MetricCard label="Applied" value={stats.applied} />
      <MetricCard label="Source warnings" value={stats.warnings} />
    </div>
  );
}

function QueueToolbar({
  queueSearch,
  setActiveView,
  setQueueSearch,
  setSortKey,
  setSourceFilter,
  setStatusFilter,
  sortKey,
  sourceFilter,
  statusFilter,
}: {
  queueSearch: string;
  setActiveView: (view: View) => void;
  setQueueSearch: (value: string) => void;
  setSortKey: (value: string) => void;
  setSourceFilter: (value: string) => void;
  setStatusFilter: (value: "all" | Status) => void;
  sortKey: string;
  sourceFilter: string;
  statusFilter: "all" | Status;
}) {
  return (
    <div className="queueToolbar panel">
      <label className="searchField">
        <Search size={16} />
        <input placeholder="Search within results" value={queueSearch} onChange={(event) => setQueueSearch(event.target.value)} />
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
        {SOURCE_OPTIONS.map(([, label]) => (
          <option key={label} value={label}>
            {label}
          </option>
        ))}
      </select>
      <select value={sortKey} onChange={(event) => setSortKey(event.target.value)}>
        <option value="score">Sort by score</option>
        <option value="date">Sort by posted date</option>
        <option value="company">Sort by company</option>
      </select>
      <button className="secondaryButton" onClick={() => setActiveView("find")} type="button">
        <SlidersHorizontal size={15} />
        Find Jobs
      </button>
    </div>
  );
}

function JobQueueRow({
  application,
  isSelected,
  onRemove,
  onSelect,
  updateStatus,
}: {
  application: Application;
  isSelected: boolean;
  onRemove: (application: Application) => void;
  onSelect: (applicationId: string) => void;
  updateStatus: (applicationId: string, status: Status) => Promise<void>;
}) {
  const score = scoreOf(application);
  return (
    <button className={isSelected ? "queueRow selected" : "queueRow"} onClick={() => onSelect(application.id)} type="button">
      <div>
        <strong>{application.job.title || "Untitled role"}</strong>
        <span>{application.job.company || "Unknown company"}</span>
      </div>
      <span>{application.job.location || "Unknown"}</span>
      <PlatformBadge label={application.job.platform || "Other"} />
      <span>{application.job.posted_age || "Unknown"}</span>
      <ScoreBadge score={score} />
      <select
        aria-label="Update status"
        onClick={(event) => event.stopPropagation()}
        onChange={(event) => void updateStatus(application.id, event.target.value as Status)}
        value={application.status}
      >
        <option value="shortlisted">Shortlisted</option>
        <option value="needs_review">Needs Review</option>
        <option value="applied">Applied</option>
        <option value="skipped">Skipped</option>
      </select>
      <button
        className="iconDanger"
        onClick={(event) => {
          event.stopPropagation();
          onRemove(application);
        }}
        type="button"
      >
        <Trash2 size={15} />
      </button>
    </button>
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

function SettingsView({ apiBase, completeness, hasProfile }: { apiBase: string; completeness: number; hasProfile: boolean }) {
  return (
    <section className="settingsGrid">
      <div className="panel">
        <p className="eyebrow">Runtime</p>
        <h2>Local app settings</h2>
        <div className="statusList">
          <InfoRow label="API base" value={apiBase} />
          <InfoRow label="Storage" value="Local SQLite" />
          <InfoRow label="Auto apply" value="Disabled" />
          <InfoRow label="Profile" value={hasProfile ? `${completeness}% complete` : "Not ready"} />
        </div>
      </div>
      <div className="panel">
        <p className="eyebrow">Workflow rules</p>
        <h2>Human approval stays required</h2>
        <div className="statusList">
          <InfoRow label="85-100" value="Strong match / shortlist" />
          <InfoRow label="60-84" value="Needs review" />
          <InfoRow label="<60" value="Skipped or hidden" />
          <InfoRow label="Applied" value="Manual only" />
        </div>
      </div>
    </section>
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

function ChipList({ items, icon: Icon, compact = false, neutral = false }: { items: string[]; icon?: LucideIcon; compact?: boolean; neutral?: boolean }) {
  if (!items.length) return <p className="mutedText">Not extracted yet.</p>;
  return (
    <div className={`${compact ? "modalChips compactChips" : "modalChips"} ${neutral ? "neutralChips" : ""}`}>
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
      if (options.activeView === "top" && (scoreOf(application) < 85 || application.status === "skipped" || application.status === "applied")) return false;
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

function queueStats(applications: Application[]) {
  return {
    top: applications.filter((item) => scoreOf(item) >= 85).length,
    needsReview: applications.filter((item) => item.status === "needs_review").length,
    shortlisted: applications.filter((item) => item.status === "shortlisted").length,
    applied: applications.filter((item) => item.status === "applied").length,
    warnings: 0,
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

function profileSkills(profile: Record<string, unknown>) {
  const flat = profileList(profile, "skills");
  const groups = profile.skill_groups;
  if (!groups || typeof groups !== "object" || Array.isArray(groups)) return flat;
  const grouped = Object.values(groups as Record<string, unknown>)
    .flatMap((value) => (Array.isArray(value) ? value.map(String) : []))
    .filter(Boolean);
  return Array.from(new Set([...flat, ...grouped]));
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
