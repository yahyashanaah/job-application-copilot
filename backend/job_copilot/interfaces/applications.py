from __future__ import annotations

import argparse
import sys
from pathlib import Path

from backend.job_copilot.infrastructure.storage.application_store import (
    DEFAULT_APPLICATIONS_PATH,
    VALID_STATUSES,
    ApplicationNotFoundError,
    format_application_row,
    list_applications,
    update_application_status,
)


def main() -> None:
    parser = argparse.ArgumentParser(description="Track saved job applications.")
    parser.add_argument(
        "--applications",
        default=str(DEFAULT_APPLICATIONS_PATH),
        help="Path to applications SQLite DB or legacy JSON file.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    list_parser = subparsers.add_parser("list", help="List saved applications.")
    list_parser.add_argument("--status", choices=VALID_STATUSES, help="Filter by status.")

    update_parser = subparsers.add_parser("update", help="Update an application status.")
    update_parser.add_argument("application_id", help="Application ID, for example APP-0001.")
    update_parser.add_argument("--status", required=True, choices=VALID_STATUSES)

    args = parser.parse_args()
    applications_path = Path(args.applications)

    if args.command == "list":
        _list(applications_path=applications_path, status=args.status)
        return

    if args.command == "update":
        _update(
            applications_path=applications_path,
            application_id=args.application_id,
            status=args.status,
        )


def _list(applications_path: Path, status: str | None) -> None:
    applications = list_applications(applications_path, status=status)
    if not applications:
        message = "No applications found."
        if status:
            message = f"No applications found for status: {status}"
        print(message)
        return

    for application in applications:
        print(format_application_row(application))


def _update(applications_path: Path, application_id: str, status: str) -> None:
    try:
        application, previous_status = update_application_status(
            applications_path=applications_path,
            application_id=application_id,
            status=status,
        )
    except ApplicationNotFoundError as error:
        print(str(error), file=sys.stderr)
        raise SystemExit(1) from error

    print(f"Updated {application['id']}: {previous_status} -> {status}")


if __name__ == "__main__":
    main()
