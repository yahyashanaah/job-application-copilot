"use client";

import {
  Briefcase,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileText,
  Filter,
  ListChecks,
  RefreshCw,
  Save,
  Search,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  XCircle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

type Status = "shortlisted" | "needs_review" | "applied" | "skipped";
type TabStatus = "all" | Status;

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
  };
  match: {
    score?: number;
    matched_skills?: string[];
    missing_skills?: string[];
    matched_skill_groups?: Record<string, string[]>;
    reason?: string;
  };
};

type SourceKey =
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

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000";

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

const statusIcons = {
  shortlisted: Star,
  needs_review: Clock3,
  applied: CheckCircle2,
  skipped: XCircle,
};

const gulfSources: SourceKey[] = [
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

const platformOptions: Array<{ label: string; value: SourceKey }> = [
  { label: "NaukriGulf", value: "naukrigulf" },
  { label: "Bayt", value: "bayt" },
  { label: "GulfTalent", value: "gulftalent" },
  { label: "Tanqeeb", value: "tanqeeb" },
  { label: "Wuzzuf", value: "wuzzuf" },
  { label: "Forasna", value: "forasna" },
  { label: "Akhtaboot", value: "akhtaboot" },
  { label: "Indeed UAE", value: "indeed" },
  { label: "Greenhouse", value: "greenhouse" },
  { label: "Lever", value: "lever" },
  { label: "Ashby", value: "ashby" },
];

const postedOptions: Array<{ label: string; value: string }> = [
  { label: "Last 24 hours", value: "1" },
  { label: "Last 3 days", value: "3" },
  { label: "Last 7 days", value: "7" },
  { label: "Last 14 days", value: "14" },
  { label: "Last 30 days", value: "30" },
  { label: "Any time", value: "" },
];

export default function JobsReviewDashboard() {
  const profileRef = useRef<HTMLElement | null>(null);
  const discoverRef = useRef<HTMLElement | null>(null);
  const [applications, setApplications] = useState<Application[]>([]);
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [profileJson, setProfileJson] = useState("");
  const [profileWarnings, setProfileWarnings] = useState<string[]>([]);
  const [isUploadingProfile, setIsUploadingProfile] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [activeTab, setActiveTab] = useState<TabStatus>("all");
  const [selectedId, setSelectedId] = useState<string>("");
  const [isLoading, setIsLoading] = useState(true);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("AI Engineer");
  const [location, setLocation] = useState("Dubai");
  const [selectedSources, setSelectedSources] = useState<SourceKey[]>(gulfSources);
  const [postedWithin, setPostedWithin] = useState("7");
  const [sourceWarnings, setSourceWarnings] = useState<SourceWarning[]>([]);

  async function loadApplications() {
    setIsLoading(true);
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications`, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Could not load applications.");
      }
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
      if (!response.ok) {
        throw new Error("Could not load profile.");
      }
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
    if (activeTab === "all") return applications;
    return applications.filter((application) => application.status === activeTab);
  }, [activeTab, applications]);

  const topMatches = useMemo(() => {
    return applications
      .filter((application) => application.status !== "skipped")
      .slice()
      .sort((a, b) => scoreOf(b) - scoreOf(a))
      .slice(0, 5);
  }, [applications]);

  const selectedApplication =
    applications.find((application) => application.id === selectedId) ??
    filteredApplications[0] ??
    applications[0];

  async function updateStatus(applicationId: string, status: Status) {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${applicationId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!response.ok) {
        throw new Error("Could not update status.");
      }
      const updated = (await response.json()) as Application;
      setApplications((current) =>
        current.map((application) => (application.id === applicationId ? updated : application)),
      );
      setSelectedId(updated.id);
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not update status.");
    }
  }

  async function removeApplication(applicationId: string) {
    setError("");
    try {
      const response = await fetch(`${API_BASE}/applications/${applicationId}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        throw new Error("Could not remove job.");
      }
      setApplications((current) => {
        const next = current.filter((application) => application.id !== applicationId);
        setSelectedId(next[0]?.id || "");
        return next;
      });
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove job.");
    }
  }

  function showStatus(status: TabStatus) {
    setActiveTab(status);
    const nextApplication =
      status === "all"
        ? applications[0]
        : applications.find((application) => application.status === status);
    setSelectedId(nextApplication?.id || "");
  }

  function showBestMatch() {
    setActiveTab("all");
    setSelectedId(topMatches[0]?.id || applications[0]?.id || "");
  }

  function jumpToProfile() {
    profileRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function jumpToDiscovery() {
    discoverRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
      if (!response.ok) {
        throw new Error("Could not upload resume.");
      }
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
      if (!response.ok) {
        throw new Error("Could not save profile.");
      }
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
    setSelectedSources((current) => {
      if (current.includes(source)) {
        return current.filter((item) => item !== source);
      }
      return [...current, source];
    });
  }

  function selectAllGulfSources() {
    setSelectedSources(gulfSources);
  }

  function selectCompanyBoardSources() {
    setSelectedSources(companyBoardSources);
  }

  async function discoverJobs() {
    setError("");
    setSourceWarnings([]);
    setIsDiscovering(true);
    const sources = selectedSources;
    const postedWithinDays = postedWithin ? Number(postedWithin) : null;
    try {
      const response = await fetch(`${API_BASE}/discover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          location,
          sources,
          raw_limit: 50,
          min_score: 60,
          save_limit: 10,
          top: 5,
          posted_within_days: postedWithinDays,
        }),
      });
      if (!response.ok) {
        throw new Error("Could not discover jobs.");
      }
      const payload = (await response.json()) as DiscoveryResponse;
      setSourceWarnings(payload.warnings ?? []);
      await loadApplications();
      setSelectedId(payload.matches[0]?.id || selectedId);
    } catch (discoverError) {
      setError(discoverError instanceof Error ? discoverError.message : "Could not discover jobs.");
    } finally {
      setIsDiscovering(false);
    }
  }

  return (
    <main className="shell">
      <aside className="sidebar" aria-label="Workspace navigation">
        <div className="brand">
          <div className="brandMark">J</div>
          <div>
            <strong>Job Copilot</strong>
            <span>AI roles pipeline</span>
          </div>
        </div>
        <nav className="sideNav" aria-label="Review controls">
          <p className="sideSectionTitle">Review views</p>
          <button
            className={activeTab === "all" ? "sideNavItem activeSideNav" : "sideNavItem"}
            onClick={() => showStatus("all")}
            type="button"
          >
            <ListChecks size={18} />
            <span>All jobs</span>
            <strong>{counts.all}</strong>
          </button>
          <button
            className={activeTab === "shortlisted" ? "sideNavItem activeSideNav" : "sideNavItem"}
            onClick={() => showStatus("shortlisted")}
            type="button"
          >
            <Star size={18} />
            <span>Shortlisted</span>
            <strong>{counts.shortlisted}</strong>
          </button>
          <button
            className={activeTab === "needs_review" ? "sideNavItem activeSideNav" : "sideNavItem"}
            onClick={() => showStatus("needs_review")}
            type="button"
          >
            <Clock3 size={18} />
            <span>Needs review</span>
            <strong>{counts.needs_review}</strong>
          </button>
          <button className="sideNavItem" onClick={showBestMatch} type="button">
            <Star size={18} />
            <span>Best matches</span>
            <strong>{topMatches.length}</strong>
          </button>
          <button className="sideNavItem" onClick={jumpToProfile} type="button">
            <FileText size={18} />
            <span>Profile</span>
            <strong>{profile?.profile?.name ? "1" : "0"}</strong>
          </button>
          <button className="sidebarAction" onClick={jumpToDiscovery} type="button">
            <Search size={18} />
            Find new jobs
          </button>
        </nav>
      </aside>

      <section className="mainArea">
        <section className="topbar" aria-label="Dashboard overview">
          <div>
            <p className="eyebrow">Human-in-the-loop job review</p>
            <h1>Review the jobs that matter</h1>
            <p className="activeProfile">
              Active profile: <strong>{profileMissing(profile) ? "Upload resume to start" : profileName(profile)}</strong>
              {profile?.updated_at ? <span>Updated {formatDate(profile.updated_at)}</span> : null}
            </p>
          </div>
          <button className="iconButton" onClick={loadApplications} aria-label="Refresh jobs">
            <RefreshCw size={18} />
          </button>
        </section>

        <section className="metrics" aria-label="Application status totals">
          <Metric label="Total" value={counts.all} icon={Briefcase} />
          <Metric label="Shortlisted" value={counts.shortlisted} icon={Star} />
          <Metric label="Needs Review" value={counts.needs_review} icon={Clock3} />
          <Metric label="Applied" value={counts.applied} icon={CheckCircle2} />
        </section>

        <section className="profilePanel" id="profile" ref={profileRef} aria-label="Candidate profile">
          <div className="profileHeader">
            <div>
              <p className="eyebrow">Candidate profile</p>
              <h2>Resume-powered matching profile</h2>
              <p>Upload a resume, review the extracted profile, and save corrections before finding jobs.</p>
            </div>
            <label className="uploadButton">
              <Upload size={17} />
              {isUploadingProfile ? "Extracting..." : "Upload Resume"}
              <input
                accept=".pdf,.docx,.doc,.png,.jpg,.jpeg"
                disabled={isUploadingProfile}
                onChange={(event) => uploadResume(event.target.files?.[0] ?? null)}
                type="file"
              />
            </label>
          </div>
          {profileWarnings.length ? (
            <div className="warningList">
              {profileWarnings.map((warning) => (
                <div className="warningItem" key={warning}>
                  {warning}
                </div>
              ))}
            </div>
          ) : null}
          <div className="profileGrid">
            <div className="profileSummary">
              <h3>{profileMissing(profile) ? "No uploaded profile yet" : profileName(profile)}</h3>
              <p>
                {profileMissing(profile)
                  ? "Upload a resume to create a fresh matching profile for this user."
                  : String(profile?.profile?.summary ?? "No profile summary yet.")}
              </p>
              <div className="chips">
                {(profileMissing(profile) ? [] : profileList(profile, "target_roles")).map((role) => (
                  <span className="chip positiveChip" key={role}>
                    {role}
                  </span>
                ))}
              </div>
              <div className="profileFacts">
                <span>{profileMissing(profile) ? "No locations yet" : profileList(profile, "locations").join(", ") || "No locations"}</span>
                <span>{profileMissing(profile) ? "No experience extracted yet" : `${String(profile?.profile?.years_experience ?? 0)} years experience`}</span>
                <span>{profileMissing(profile) ? "Waiting for resume upload" : profile?.source_filename || "Uploaded profile"}</span>
              </div>
            </div>
            <div className="profileEditor">
              <textarea
                aria-label="Editable candidate profile JSON"
                value={profileJson}
                onChange={(event) => setProfileJson(event.target.value)}
              />
              <button className="saveProfileButton" disabled={isSavingProfile} onClick={saveProfile} type="button">
                <Save size={16} />
                {isSavingProfile ? "Saving..." : "Save Profile"}
              </button>
            </div>
          </div>
        </section>

        <section className="discoverPanel" id="discover" ref={discoverRef} aria-label="Find real jobs">
          <div>
            <p className="eyebrow">Real job discovery</p>
            <h2>Find Arab and Gulf region jobs</h2>
          </div>
          <div className="discoverControls">
            <label className="field">
              <span>Role</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label className="field">
              <span>Location</span>
              <input value={location} onChange={(event) => setLocation(event.target.value)} />
            </label>
            <label className="field">
              <span>Posted</span>
              <select value={postedWithin} onChange={(event) => setPostedWithin(event.target.value)}>
                {postedOptions.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="discoverButton"
              disabled={isDiscovering || !query.trim()}
              onClick={discoverJobs}
              type="button"
            >
              <SlidersHorizontal size={17} />
              {isDiscovering ? "Finding..." : "Find Jobs"}
            </button>
          </div>
          <div className="platformPicker" aria-label="Select job platforms">
            <div className="platformPickerHeader">
              <span>Platforms</span>
              <div>
                <button type="button" onClick={selectAllGulfSources}>
                  Gulf sources
                </button>
                <button type="button" onClick={selectCompanyBoardSources}>
                  Company boards
                </button>
              </div>
            </div>
            <div className="sourceGrid">
              {platformOptions.map((option) => (
                <label className="sourceCheck" key={option.value}>
                  <input
                    checked={selectedSources.includes(option.value)}
                    onChange={() => toggleSource(option.value)}
                    type="checkbox"
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </div>
          {sourceWarnings.length ? (
            <div className="warningList">
              {sourceWarnings.map((warning) => (
                <div className="warningItem" key={warningText(warning)}>
                  {warningText(warning)}
                  {typeof warning !== "string" && warning.url ? (
                    <a href={warning.url} target="_blank" rel="noreferrer">
                      Open source
                    </a>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        <section className="workspace" id="jobs">
          <div className="listPane">
          <div className="paneHeader">
            <div>
              <p className="eyebrow">Review queue</p>
              <h2>Best jobs first</h2>
            </div>
            <Filter size={18} aria-hidden="true" />
          </div>

          <div className="tabs" role="tablist" aria-label="Filter applications by status">
            {tabs.map((tab) => (
              <button
                key={tab.value}
                className={activeTab === tab.value ? "tab activeTab" : "tab"}
                onClick={() => setActiveTab(tab.value)}
                type="button"
              >
                {tab.label}
                <span>{counts[tab.value]}</span>
              </button>
            ))}
          </div>

          <div className="topMatches" id="top-matches">
            {topMatches.map((application) => (
              <button
                key={application.id}
                className="topMatch"
                onClick={() => setSelectedId(application.id)}
                type="button"
              >
                <span>{application.job.title || "Untitled role"}</span>
                <strong>{scoreOf(application)}/100</strong>
              </button>
            ))}
            {topMatches.length === 0 ? (
              <div className="emptyTopMatch">
                <Search size={16} />
                Run the collector to add top matches.
              </div>
            ) : null}
          </div>

          <div className="jobList" aria-live="polite">
            {isLoading ? <p className="emptyState">Loading jobs...</p> : null}
            {!isLoading && filteredApplications.length === 0 ? (
              <p className="emptyState">No jobs in this status.</p>
            ) : null}
            {filteredApplications.map((application) => (
              <button
                key={application.id}
                className={
                  selectedApplication?.id === application.id ? "jobRow selectedJobRow" : "jobRow"
                }
                onClick={() => setSelectedId(application.id)}
                type="button"
              >
                <div className="scorePill">{scoreOf(application)}</div>
                <div className="jobSummary">
                  <strong>{application.job.title || "Untitled role"}</strong>
                  <span>
                    {application.job.company || "Unknown company"} ·{" "}
                    {application.job.location || "Unknown location"} ·{" "}
                    {application.job.platform || "Other"} · {application.job.posted_age || "Unknown"}
                  </span>
                </div>
                <StatusBadge status={application.status} />
              </button>
            ))}
          </div>
          </div>

          <div className="detailPane">
          {error ? <div className="errorBanner">{error}</div> : null}
          {selectedApplication ? (
            <JobDetails
              application={selectedApplication}
              onRemove={removeApplication}
              onUpdateStatus={updateStatus}
            />
          ) : (
            <p className="emptyState">Select a job to review details.</p>
          )}
          </div>
        </section>
      </section>
    </main>
  );
}

function JobDetails({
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
            <span>{application.job.platform || "Other"}</span>
            <span>{application.job.posted_age || "Unknown"}</span>
          </div>
          <h2>{application.job.title || "Untitled role"}</h2>
          <p>
            {application.job.company || "Unknown company"} ·{" "}
            {application.job.location || "Unknown location"}
          </p>
        </div>
        <div className="largeScore">
          <strong>{scoreOf(application)}</strong>
          <span>/100</span>
        </div>
      </div>

      <div className="actions" aria-label="Manual application status actions">
        <StatusAction
          label="Shortlist"
          status="shortlisted"
          currentStatus={application.status}
          applicationId={application.id}
          onUpdateStatus={onUpdateStatus}
        />
        <StatusAction
          label="Needs Review"
          status="needs_review"
          currentStatus={application.status}
          applicationId={application.id}
          onUpdateStatus={onUpdateStatus}
        />
        <StatusAction
          label="Mark Applied"
          status="applied"
          currentStatus={application.status}
          applicationId={application.id}
          onUpdateStatus={onUpdateStatus}
        />
        <StatusAction
          label="Skip"
          status="skipped"
          currentStatus={application.status}
          applicationId={application.id}
          onUpdateStatus={onUpdateStatus}
        />
        <button
          className="actionButton dangerAction"
          onClick={() => onRemove(application.id)}
          type="button"
        >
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

      <section className="detailSection">
        <h3>Reason</h3>
        <p>{application.match.reason || "No reason available."}</p>
      </section>

      <section className="detailGrid">
        <div className="detailSection">
          <h3>Matched Skill Groups</h3>
          <div className="groupList">
            {Object.entries(matchedGroups).map(([group, skills]) => (
              <div key={group} className="skillGroup">
                <strong>{group}</strong>
                <span>{skills.join(", ")}</span>
              </div>
            ))}
            {Object.keys(matchedGroups).length === 0 ? <p>None</p> : null}
          </div>
        </div>

        <div className="detailSection">
          <h3>Skill Check</h3>
          <div className="chips">
            {matchedSkills.slice(0, 14).map((skill) => (
              <span className="chip positiveChip" key={skill}>
                {skill}
              </span>
            ))}
            {missingSkills.map((skill) => (
              <span className="chip warningChip" key={skill}>
                Missing: {skill}
              </span>
            ))}
          </div>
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

function StatusBadge({ status }: { status: Status }) {
  const Icon = statusIcons[status];
  return (
    <span className={`statusBadge ${status}`}>
      <Icon size={14} />
      {statusCopy[status]}
    </span>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
}) {
  return (
    <div className="metric">
      <Icon size={18} />
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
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

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
