// A recipe as a real PDF file, made in the browser.
//
// Not window.print(): that only opens the print dialog, and in an app on the
// home screen of an iPhone it often does nothing at all. Here the file is
// built with jsPDF and handed to the share sheet (phone) or downloaded.
//
// No imports from the rest of the app except the pure quantity functions, so
// other pages can load this module too.

import { scaleIngredient, splitIngredient, isHeading } from './quantity.js';

const JSPDF = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
let loading = null;

/** Fetch the PDF library. Call it early so the tap itself goes fast. */
export function loadPdfLibrary() {
    if (window.jspdf?.jsPDF) return Promise.resolve();
    loading ||= new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = JSPDF;
        script.onload = () => resolve();
        script.onerror = () => { loading = null; script.remove(); reject(new Error('PDF library not loaded')); };
        document.head.appendChild(script);
    });
    return loading;
}

// The built-in PDF fonts only know Western European characters. Everything
// else is rewritten ("⅓" becomes "1/3") or dropped, never printed as garbage.
const CP1252_EXTRA = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const printable = ch => ch === '\n' || (ch >= ' ' && ch <= '~') || (ch >= '\u00a0' && ch <= '\u00ff') || CP1252_EXTRA.includes(ch);

export function pdfText(value) {
    let out = '';
    let previous = '';
    for (const ch of String(value ?? '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ')) {
        if (printable(ch)) { out += ch; previous = ch; continue; }
        const plain = [...ch.normalize('NFKD').replace(/\u2044/g, '/')].filter(printable).join('');
        // "1⅓" must not turn into "11/3".
        if (/^\d+\/\d+$/.test(plain) && /\d/.test(previous)) out += ' ';
        out += plain;
        previous = plain.slice(-1) || previous;
    }
    return out;
}

function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

export function pdfFileName(recipe) {
    // Plain letters only: some browsers drop a file name with accents in it.
    const base = String(recipe.title ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g, '')
        .replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    return `${base || 'Recipe'}.pdf`;
}

/** Build the PDF. Returns a File. */
export async function recipePdfFile(recipe, factor = 1) {
    await loadPdfLibrary();
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 56;
    const width = pageWidth - margin * 2;
    const bottom = pageHeight - margin;
    let y = margin;

    const font = (size, style = 'normal', gray = 0) => {
        doc.setFont('helvetica', style);
        doc.setFontSize(size);
        doc.setTextColor(gray);
    };
    const room = height => { if (y + height > bottom) { doc.addPage(); y = margin; } };
    // Draw wrapped lines at x. Lines move to the next page one by one.
    const lines = (list, x, lineHeight) => {
        for (const line of list) {
            room(lineHeight);
            doc.text(line, x, y + lineHeight * 0.75);
            y += lineHeight;
        }
    };
    const paragraph = (text, { size = 11, style = 'normal', gray = 0, x = margin, max = width, lineHeight = size * 1.45 } = {}) => {
        font(size, style, gray);
        lines(doc.splitTextToSize(pdfText(text), max), x, lineHeight);
    };
    const heading = text => {
        y += 18;
        room(60); // never leave a heading alone at the foot of a page
        font(10, 'bold');
        doc.text(text.toUpperCase(), margin, y + 8, { charSpace: 0.8 });
        y += 14;
        doc.setDrawColor(0);
        doc.setLineWidth(0.8);
        doc.line(margin, y, margin + width, y);
        y += 10;
    };

    paragraph(recipe.title || 'Recipe', { size: 24, style: 'bold', lineHeight: 28 });
    const meta = [recipe.servings, hostOf(recipe.source) || recipe.source].filter(Boolean).join('  ·  ');
    if (meta) { y += 4; paragraph(meta, { size: 10, gray: 90 }); }

    // Ingredients: amounts in their own column, like on screen.
    const ingredients = (recipe.ingredients || []).map(text => {
        if (isHeading(text)) return { heading: pdfText(text).replace(/:\s*$/, '') };
        const { amount, name } = splitIngredient(scaleIngredient(text, factor));
        return { amount: pdfText(amount), name: pdfText(name) };
    });
    if (ingredients.length) {
        heading('Ingredients');
        font(11, 'bold');
        const widest = Math.max(0, ...ingredients.map(i => i.amount ? doc.getTextWidth(i.amount) : 0));
        const column = widest ? Math.min(widest, width * 0.4) + 14 : 0;
        const lineHeight = 16;
        for (const item of ingredients) {
            if (item.heading) {
                y += 6;
                paragraph(item.heading, { size: 11, style: 'bold', lineHeight });
                continue;
            }
            font(11, 'bold');
            const amountLines = item.amount ? doc.splitTextToSize(item.amount, column - 13) : [];
            font(11);
            const nameLines = doc.splitTextToSize(item.name || ' ', width - column);
            const rows = Math.max(amountLines.length, nameLines.length);
            room(rows * lineHeight);
            const top = y;
            font(11, 'bold');
            amountLines.forEach((line, i) => doc.text(line, margin, top + i * lineHeight + 12));
            font(11);
            nameLines.forEach((line, i) => doc.text(line, margin + column, top + i * lineHeight + 12));
            y = top + rows * lineHeight;
        }
    }

    const steps = (recipe.instructions || []).filter(Boolean);
    if (steps.length) {
        heading('Method');
        const indent = 26;
        const lineHeight = 16;
        steps.forEach((step, index) => {
            font(11);
            const stepLines = doc.splitTextToSize(pdfText(step), width - indent);
            // Keep a step together when it fits on one page.
            if (stepLines.length * lineHeight < bottom - margin) room(stepLines.length * lineHeight);
            else room(lineHeight);
            font(11, 'bold');
            doc.text(String(index + 1), margin, y + lineHeight * 0.75);
            font(11);
            lines(stepLines, margin + indent, lineHeight);
            y += 6;
        });
    }

    if (recipe.notes) {
        heading('Notes');
        paragraph(recipe.notes);
    }

    if (/^https?:\/\//i.test(recipe.source || '')) {
        y += 18;
        paragraph(recipe.source, { size: 9, gray: 90 });
    }

    const name = pdfFileName(recipe);
    return new File([doc.output('blob')], name, { type: 'application/pdf' });
}

const canShare = file => !!navigator.canShare?.({ files: [file] });
// The share sheet is how you save or send a file on a phone. On a computer a
// plain download is what people expect.
const prefersSharing = () => window.matchMedia?.('(pointer: coarse)').matches;

function download(file) {
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/**
 * Hand the file to the user. Returns 'shared', 'downloaded', 'cancelled', or
 * 'needs-tap': the browser wants a fresh tap before it opens the share sheet
 * (the library took too long to load). Call sharePdf again from that tap.
 */
export async function sharePdf(file, title = file.name) {
    if (!(prefersSharing() && canShare(file))) { download(file); return 'downloaded'; }
    try {
        await navigator.share({ files: [file], title });
        return 'shared';
    } catch (error) {
        if (error?.name === 'AbortError') return 'cancelled';
        if (error?.name === 'NotAllowedError') return 'needs-tap';
        download(file);
        return 'downloaded';
    }
}
