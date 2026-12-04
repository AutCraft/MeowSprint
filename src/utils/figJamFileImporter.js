/**
 * Hybrid FigJam / Spec File Importer Utilities:
 * - Client-side PDF Text Layer Extraction + Visual Canvas Fallback (pdfjs-dist, lazy loaded)
 * - Client-side Image Compression (< 1.5 MB for Vercel Hobby 4.5 MB payload limit)
 * - FigJam Exported CSV Parser (RFC-4180 multiline-safe)
 * - AI Extraction Prompts for combining Visual Flow (PDF/Image) + Exact Text Layer
 */

import { translate, getAiLanguageName, getStoredLang } from '../i18n/index.jsx';

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(translate('Unable to read the file.')));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToBase64(
  file,
  { maxDim = 2000, quality = 0.86 } = {}
) {
  // If already small (< 1.2 MB), keep original bytes without re-encoding
  if (file.size <= 1.2 * 1024 * 1024) {
    const base64 = await fileToBase64(file);
    return {
      base64,
      mimeType: file.type || 'image/png',
      name: file.name,
    };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
        URL.revokeObjectURL(objectUrl);
        resolve({
          base64,
          mimeType: 'image/jpeg',
          name: file.name.replace(/\.[^.]+$/, '.jpg'),
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(translate('Unable to load the image file for processing.')));
    };
    img.src = objectUrl;
  });
}

/**
 * RFC-4180 CSV parser supporting quoted multiline cells (standard FigJam Export as CSV).
 */
export function parseFigJamCsv(csvText, fileName = 'FigJam Export') {
  const text = String(csvText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.trim() || row.length > 0) {
    row.push(cell.trim());
    if (row.some((v) => v.length > 0)) rows.push(row);
  }

  if (rows.length === 0) return '';

  const headers = rows[0].map((h) => h.toLowerCase());
  const textIdx = headers.findIndex((h) =>
    ['text', 'content', 'label', 'note', 'title', 'description'].includes(h)
  );
  const typeIdx = headers.findIndex((h) => ['type', 'kind', 'shape'].includes(h));
  const sectionIdx = headers.findIndex((h) =>
    ['section', 'group', 'frame', 'category'].includes(h)
  );

  // If recognizable FigJam CSV columns exist, format cleanly grouped by Section
  if (textIdx >= 0 && rows.length > 1) {
    const bySection = new Map();
    for (const r of rows.slice(1)) {
      const content = String(r[textIdx] || '').replace(/\s*\n+\s*/g, ' | ').trim();
      if (!content) continue;
      const sec = (sectionIdx >= 0 && r[sectionIdx]) || 'General';
      const typeTag = typeIdx >= 0 && r[typeIdx] ? `[${r[typeIdx]}] ` : '';
      if (!bySection.has(sec)) bySection.set(sec, []);
      bySection.get(sec).push(`- ${typeTag}${content}`);
    }

    const lines = [`# FigJam CSV Import: ${fileName}`, ''];
    for (const [sec, items] of bySection.entries()) {
      lines.push(`## Section: ${sec}`, ...items, '');
    }
    return lines.join('\n').trim();
  }

  // Generic CSV fallback
  const lines = [`# CSV Import: ${fileName}`, ''];
  for (const r of rows) {
    const joined = r.filter(Boolean).join(' | ');
    if (joined) lines.push(`- ${joined}`);
  }
  return lines.join('\n').trim();
}

/**
 * Extracts exact embedded text layer from a PDF locally in the browser using pdfjs-dist,
 * AND optionally renders page 1 to a compressed JPEG when raw PDF exceeds Vercel's 4.5MB limit.
 */
export async function extractPdfLocally(file, { renderPreviewImage = false } = {}) {
  try {
    const [pdfjsLib, workerModule] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    if (pdfjsLib.GlobalWorkerOptions && workerModule?.default) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
    }

    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pageCount = pdf.numPages || 1;

    const pageTexts = [];
    let previewImageAttachment = null;

    const maxPagesToExtract = Math.min(pageCount, 12);
    for (let pNum = 1; pNum <= maxPagesToExtract; pNum++) {
      const page = await pdf.getPage(pNum);
      const textContent = await page.getTextContent();

      // Group text items by approximate Y row (top-to-bottom), then X (left-to-right)
      const items = (textContent.items || [])
        .filter((it) => typeof it.str === 'string' && it.str.trim())
        .map((it) => ({
          str: it.str.trim(),
          x: Math.round(it.transform?.[4] ?? 0),
          y: Math.round(it.transform?.[5] ?? 0),
        }));

      items.sort((a, b) => b.y - a.y || a.x - b.x);

      const rows = [];
      for (const it of items) {
        const lastRow = rows[rows.length - 1];
        if (lastRow && Math.abs(lastRow.y - it.y) <= 10) {
          lastRow.parts.push(it);
        } else {
          rows.push({ y: it.y, parts: [it] });
        }
      }

      const cleanPageLines = rows
        .map((r) =>
          r.parts
            .sort((a, b) => a.x - b.x)
            .map((p) => p.str)
            .join(' ')
            .replace(/\s{2,}/g, ' ')
            .trim()
        )
        .filter(Boolean);

      if (cleanPageLines.length > 0) {
        pageTexts.push(
          pageCount > 1
            ? `## Page ${pNum}\n${cleanPageLines.join('\n')}`
            : cleanPageLines.join('\n')
        );
      }

      // Render page 1 as compressed JPEG fallback if raw PDF is too big (> 3 MB) for Vercel Hobby
      if (renderPreviewImage && pNum === 1) {
        try {
          const baseViewport = page.getViewport({ scale: 1 });
          const targetScale = Math.min(
            2.2,
            2200 / Math.max(baseViewport.width || 1, baseViewport.height || 1)
          );
          const viewport = page.getViewport({ scale: Math.max(0.5, targetScale) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(viewport.width);
          canvas.height = Math.round(viewport.height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          previewImageAttachment = {
            base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
            mimeType: 'image/jpeg',
            name: file.name.replace(/\.pdf$/i, '.jpg'),
          };
        } catch {
          // non-blocking
        }
      }
    }

    const extractedText = pageTexts.join('\n\n').trim();
    return {
      ok: true,
      pageCount,
      extractedText,
      previewImageAttachment,
    };
  } catch (err) {
    return {
      ok: false,
      pageCount: 0,
      extractedText: '',
      previewImageAttachment: null,
      error: err?.message || translate('PDF local parser unavailable'),
    };
  }
}

export function buildFileExtractSystemPrompt({ lang } = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  return `You are a Senior Product & Technical Analyst who specializes in reading FigJam sections (PDFs or Flowchart / Sticky Notes / Spec images) and converting them into cleanly structured Markdown ready for Azure DevOps work item breakdown.

Your task:
From the attached file (and the extracted PDF text layer, if provided), summarize and organize all content into comprehensive Markdown without omitting any important conditions, numbers, or IDs:

# [Feature / Section Name]
## Flowchart / Workflow
- [Step 1] --(condition if any)--> [Step 2]
## Requirements, Sticky Notes & Business Rules
- (Capture all conditions, buttons, menus, states, and error/edge cases shown in the file)
## UI / Screens & Related Data (if any)
- (List screen names, fields, or APIs/IDs shown in the file)

**Important Rules:**
- Stick strictly to the actual text in the file; do not invent details that are not present.
- Write all human-readable summaries, headings, workflow steps, and requirements in ${aiLanguageName}. Keep JSON keys, enum values (reuse/modify/new/verify), technical identifiers, and Azure DevOps Work Item Types / Activity values in English.
- Respond in pure Markdown only, concise yet complete. Do not include <think> blocks.`;
}

export function buildFileExtractUserPrompt({ fileName, localPdfText = '', lang } = {}) {
  const aiLanguageName = getAiLanguageName(lang || getStoredLang());
  const parts = [
    `Please read the attached file "${fileName}" and convert all flows, connector arrows, sticky notes, and business rules into cleanly structured Markdown in ${aiLanguageName}.`,
  ];
  if (localPdfText?.trim()) {
    parts.push(
      `=== RAW TEXT EXTRACTED FROM PDF TEXT LAYER (use to verify exact spelling and numbers 100%) ===\n${localPdfText.slice(
        0,
        18000
      )}`
    );
  }
  return parts.join('\n\n');
}
