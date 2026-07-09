from __future__ import annotations

from dataclasses import dataclass
import os
from pathlib import Path
import shutil

from backend.job_copilot.config import load_env_files


SUPPORTED_RESUME_EXTENSIONS = {".pdf", ".docx", ".doc", ".png", ".jpg", ".jpeg"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg"}


@dataclass(frozen=True)
class ExtractedResumeText:
    text: str
    warnings: list[str]


def extract_resume_text(path: Path) -> ExtractedResumeText:
    suffix = path.suffix.lower()
    if suffix not in SUPPORTED_RESUME_EXTENSIONS:
        raise UnsupportedResumeTypeError(f"Unsupported resume type: {suffix}")
    if suffix == ".pdf":
        return _extract_pdf(path)
    if suffix == ".docx":
        return _extract_docx(path)
    if suffix == ".doc":
        return ExtractedResumeText(
            text="",
            warnings=["Legacy .doc files are accepted, but direct extraction is not supported yet. Please export as PDF or DOCX."],
        )
    return _extract_image(path)


def _extract_pdf(path: Path) -> ExtractedResumeText:
    try:
        from pypdf import PdfReader
    except Exception:
        return ExtractedResumeText(text="", warnings=["PDF extraction dependency is missing: pypdf."])

    reader = PdfReader(str(path))
    pages = [(page.extract_text() or "").strip() for page in reader.pages]
    text = "\n\n".join(page for page in pages if page)
    warnings = [] if text else ["No readable text was found in the PDF. It may be scanned."]
    return ExtractedResumeText(text=text, warnings=warnings)


def _extract_docx(path: Path) -> ExtractedResumeText:
    try:
        from docx import Document
    except Exception:
        return ExtractedResumeText(text="", warnings=["DOCX extraction dependency is missing: python-docx."])

    document = Document(str(path))
    paragraphs = [paragraph.text.strip() for paragraph in document.paragraphs if paragraph.text.strip()]
    text = "\n".join(paragraphs)
    warnings = [] if text else ["No readable text was found in the DOCX file."]
    return ExtractedResumeText(text=text, warnings=warnings)


def _extract_image(path: Path) -> ExtractedResumeText:
    load_env_files()
    try:
        from PIL import Image
        import pytesseract
    except Exception:
        return ExtractedResumeText(
            text="",
            warnings=["Image resume accepted, but OCR dependencies are missing: install Pillow and pytesseract."],
        )

    tesseract_cmd = os.environ.get("TESSERACT_CMD") or shutil.which("tesseract")
    if not tesseract_cmd:
        return ExtractedResumeText(
            text="",
            warnings=[
                "Image resume accepted, but the Tesseract OCR engine is not installed or not on PATH. "
                "Install Tesseract OCR for Windows, or set TESSERACT_CMD in backend/.env."
            ],
        )

    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd
    try:
        text = pytesseract.image_to_string(Image.open(path)).strip()
    except Exception as error:
        return ExtractedResumeText(
            text="",
            warnings=[f"OCR could not read this image resume: {error.__class__.__name__}."],
        )
    warnings = [] if text else ["OCR did not find readable text in the image."]
    return ExtractedResumeText(text=text, warnings=warnings)


class UnsupportedResumeTypeError(Exception):
    pass
