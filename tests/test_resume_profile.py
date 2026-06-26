import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from docx import Document
from openai import AuthenticationError

from backend.job_copilot.application.profile_ingestion import structure_resume_with_openai
from backend.job_copilot.infrastructure.resume.resume_extractor import (
    ExtractedResumeText,
    UnsupportedResumeTypeError,
    extract_resume_text,
)
from backend.job_copilot.infrastructure.storage.profile_store import (
    get_active_profile,
    save_active_profile,
)


class ResumeExtractorTest(unittest.TestCase):
    def test_docx_extraction_reads_text(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "resume.docx"
            document = Document()
            document.add_paragraph("AI Engineer")
            document.save(path)

            extracted = extract_resume_text(path)

        self.assertEqual(extracted.text, "AI Engineer")
        self.assertEqual(extracted.warnings, [])

    def test_pdf_extraction_uses_pypdf(self):
        fake_page = Mock()
        fake_page.extract_text.return_value = "PDF Resume"
        fake_reader = Mock()
        fake_reader.pages = [fake_page]
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "resume.pdf"
            path.write_bytes(b"%PDF")
            with patch("pypdf.PdfReader", return_value=fake_reader):
                extracted = extract_resume_text(path)

        self.assertEqual(extracted.text, "PDF Resume")

    def test_image_extraction_warns_when_ocr_dependencies_are_missing(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "resume.png"
            path.write_bytes(b"fake")
            extracted = extract_resume_text(path)

        self.assertEqual(extracted.text, "")
        self.assertTrue(any("OCR" in warning for warning in extracted.warnings))

    def test_unsupported_file_type_raises(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "resume.txt"
            path.write_text("resume", encoding="utf-8")
            with self.assertRaises(UnsupportedResumeTypeError):
                extract_resume_text(path)


class ProfileStoreAndStructuringTest(unittest.TestCase):
    def test_profile_store_separates_private_contact(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            database_path = Path(temp_dir) / "applications.db"

            save_active_profile(
                profile={**_profile_payload(), "email": "private@example.com"},
                database_path=database_path,
            )
            stored = get_active_profile(database_path)

        assert stored is not None
        self.assertNotIn("email", stored["profile"])
        self.assertEqual(stored["private_contact"]["email"], "private@example.com")

    def test_openai_structuring_uses_mocked_structured_response(self):
        previous_key = os.environ.get("OPENAI_API_KEY")
        previous_llm_key = os.environ.get("LLM_API_KEY")
        previous_provider = os.environ.get("LLM_PROVIDER")
        os.environ["OPENAI_API_KEY"] = "test-key"
        os.environ["LLM_API_KEY"] = "test-key"
        os.environ["LLM_PROVIDER"] = "openai"
        fake_response = Mock()
        fake_response.output_text = json.dumps(
            {
                "profile": _profile_payload(),
                "private_contact": {"email": "private@example.com"},
                "warnings": ["ok"],
            }
        )
        fake_client = Mock()
        fake_client.responses.create.return_value = fake_response
        try:
            with patch("backend.job_copilot.application.profile_ingestion.OpenAI", return_value=fake_client):
                structured = structure_resume_with_openai(ExtractedResumeText(text="Resume text", warnings=[]))
        finally:
            if previous_key is None:
                os.environ.pop("OPENAI_API_KEY", None)
            else:
                os.environ["OPENAI_API_KEY"] = previous_key
            if previous_llm_key is None:
                os.environ.pop("LLM_API_KEY", None)
            else:
                os.environ["LLM_API_KEY"] = previous_llm_key
            if previous_provider is None:
                os.environ.pop("LLM_PROVIDER", None)
            else:
                os.environ["LLM_PROVIDER"] = previous_provider

        self.assertEqual(structured["profile"]["name"], "Test Candidate")
        self.assertEqual(structured["private_contact"]["email"], "private@example.com")
        self.assertEqual(fake_client.responses.create.call_args.kwargs["text"]["format"]["type"], "json_schema")

    def test_deepseek_with_openai_project_key_returns_warning_not_exception(self):
        previous_llm_key = os.environ.get("LLM_API_KEY")
        previous_deepseek_key = os.environ.get("DEEPSEEK_API_KEY")
        previous_provider = os.environ.get("LLM_PROVIDER")
        previous_base_url = os.environ.get("LLM_BASE_URL")
        os.environ["LLM_PROVIDER"] = "deepseek"
        os.environ["DEEPSEEK_API_KEY"] = "sk-proj-invalid"
        os.environ.pop("LLM_API_KEY", None)
        os.environ["LLM_BASE_URL"] = "https://api.deepseek.com"
        try:
            structured = structure_resume_with_openai(ExtractedResumeText(text="Jane Candidate", warnings=[]))
        finally:
            _restore_env("LLM_API_KEY", previous_llm_key)
            _restore_env("DEEPSEEK_API_KEY", previous_deepseek_key)
            _restore_env("LLM_PROVIDER", previous_provider)
            _restore_env("LLM_BASE_URL", previous_base_url)

        self.assertEqual(structured["profile"]["name"], "Jane Candidate")
        self.assertTrue(any("looks like an OpenAI project key" in warning for warning in structured["warnings"]))

    def test_llm_authentication_error_returns_warning_not_exception(self):
        previous_llm_key = os.environ.get("LLM_API_KEY")
        previous_provider = os.environ.get("LLM_PROVIDER")
        os.environ["LLM_PROVIDER"] = "openai"
        os.environ["LLM_API_KEY"] = "test-key"
        fake_client = Mock()
        fake_client.responses.create.side_effect = AuthenticationError(
            "bad key",
            response=Mock(status_code=401, request=Mock()),
            body={"error": {"message": "bad key"}},
        )
        try:
            with patch("backend.job_copilot.application.profile_ingestion.OpenAI", return_value=fake_client):
                structured = structure_resume_with_openai(ExtractedResumeText(text="Jane Candidate", warnings=[]))
        finally:
            _restore_env("LLM_API_KEY", previous_llm_key)
            _restore_env("LLM_PROVIDER", previous_provider)

        self.assertEqual(structured["profile"]["name"], "Jane Candidate")
        self.assertTrue(any("LLM structuring failed" in warning for warning in structured["warnings"]))


def _profile_payload() -> dict[str, object]:
    return {
        "name": "Test Candidate",
        "summary": "AI Engineer",
        "target_roles": ["AI Engineer"],
        "locations": ["Dubai"],
        "years_experience": 5,
        "skills": ["Python"],
        "skill_groups": {"Backend": ["Python"]},
        "salary_expected": None,
        "notice_period": None,
        "visa_status": None,
        "education": [],
        "experience": [],
        "projects": [],
        "certifications": [],
        "languages": ["English"],
    }


def _restore_env(name: str, value: str | None) -> None:
    if value is None:
        os.environ.pop(name, None)
    else:
        os.environ[name] = value


if __name__ == "__main__":
    unittest.main()
