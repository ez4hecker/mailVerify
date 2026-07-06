const fs = require('fs');
const path = require('path');

// Simple CSV parser that handles quoted fields
function parseCSV(text) {
    const lines = text.split('\n');
    if (lines.length < 2) return [];
    
    const parseRow = (line) => {
        const fields = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
                inQuotes = !inQuotes;
            } else if (ch === ',' && !inQuotes) {
                fields.push(current.trim());
                current = '';
            } else {
                current += ch;
            }
        }
        fields.push(current.trim().replace(/\r$/, ''));
        return fields;
    };

    const headers = parseRow(lines[0]);
    const rows = [];
    for (let i = 1; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        const values = parseRow(lines[i]);
        const obj = {};
        headers.forEach((h, idx) => {
            obj[h.replace(/^\?/, '').trim()] = (values[idx] || '').trim();
        });
        rows.push(obj);
    }
    return rows;
}

// Load files
const ourFile = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'test2res.csv'), 'utf-8');
const rivalFile = fs.readFileSync(path.join(__dirname, '..', '..', 'docs', 'Aicera Generic 4K_FULL_REPORT_MILLIONVERIFIER.COM.csv'), 'utf-8');

const ourResults = parseCSV(ourFile);
const rivalResults = parseCSV(rivalFile);

console.log(`\n${'='.repeat(70)}`);
console.log(`  ACCURACY COMPARISON: Ours vs MillionVerifier`);
console.log(`${'='.repeat(70)}\n`);
console.log(`Our results:   ${ourResults.length} emails`);
console.log(`Rival results: ${rivalResults.length} emails\n`);

// Build lookup maps by email
const ourMap = new Map();
ourResults.forEach(r => {
    const email = (r.Email || r.email || '').toLowerCase().trim();
    if (email) ourMap.set(email, r);
});

const rivalMap = new Map();
rivalResults.forEach(r => {
    const email = (r.Email || r.email || '').toLowerCase().trim();
    if (email) rivalMap.set(email, r);
});

// Find common emails
const commonEmails = [];
for (const email of ourMap.keys()) {
    if (rivalMap.has(email)) commonEmails.push(email);
}
console.log(`Common emails: ${commonEmails.length}\n`);

// --- Distribution ---
console.log(`${'─'.repeat(70)}`);
console.log(`  STATUS DISTRIBUTION`);
console.log(`${'─'.repeat(70)}\n`);

// Our distribution
const ourDist = {};
ourResults.forEach(r => {
    const s = r.status || 'unknown';
    ourDist[s] = (ourDist[s] || 0) + 1;
});
console.log('Ours:');
Object.entries(ourDist).sort((a,b) => b[1]-a[1]).forEach(([k,v]) => {
    console.log(`  ${k.padEnd(20)} ${String(v).padStart(5)}  (${(v/ourResults.length*100).toFixed(1)}%)`);
});

// Rival distribution
const rivalDist = {};
rivalResults.forEach(r => {
    const s = r.quality || r.result || 'unknown';
    rivalDist[s] = (rivalDist[s] || 0) + 1;
});
console.log('\nMillionVerifier (quality):');
Object.entries(rivalDist).sort((a,b) => b[1]-a[1]).forEach(([k,v]) => {
    console.log(`  ${k.padEnd(20)} ${String(v).padStart(5)}  (${(v/rivalResults.length*100).toFixed(1)}%)`);
});

// Rival result column distribution
const rivalResDist = {};
rivalResults.forEach(r => {
    const s = r.result || 'unknown';
    rivalResDist[s] = (rivalResDist[s] || 0) + 1;
});
console.log('\nMillionVerifier (result):');
Object.entries(rivalResDist).sort((a,b) => b[1]-a[1]).forEach(([k,v]) => {
    console.log(`  ${k.padEnd(20)} ${String(v).padStart(5)}  (${(v/rivalResults.length*100).toFixed(1)}%)`);
});

// --- Mapping ---
// Normalize statuses to comparable categories
function normalizeOurs(row) {
    const s = (row.status || '').toLowerCase();
    if (s === 'valid') return 'valid';
    if (s === 'invalid') return 'invalid';
    if (s === 'catch-all' || s === 'catchall' || s === 'catch_all') return 'catch-all';
    if (s === 'unverifiable' || s === 'unknown') return 'unknown';
    return s || 'unknown';
}

function normalizeRival(row) {
    const q = (row.quality || '').toLowerCase();
    const r = (row.result || '').toLowerCase();
    
    if (q === 'good' && r === 'ok') return 'valid';
    if (q === 'bad' || r === 'error' || r === 'dead_server' || r === 'smtp_error') return 'invalid';
    if (q === 'risky' && (r === 'catch_all' || r === 'ok')) return 'catch-all';
    if (q === 'unknown' || r === 'unknown') return 'unknown';
    if (r === 'ok' && q === 'risky') return 'catch-all';
    
    // More mappings
    if (q === 'bad') return 'invalid';
    if (q === 'good') return 'valid';
    if (q === 'risky') return 'catch-all';
    return 'unknown';
}

// --- Cross comparison ---
console.log(`\n${'─'.repeat(70)}`);
console.log(`  CROSS COMPARISON (${commonEmails.length} common emails)`);
console.log(`${'─'.repeat(70)}\n`);

const matrix = {};
const categories = ['valid', 'invalid', 'catch-all', 'unknown'];
categories.forEach(o => {
    matrix[o] = {};
    categories.forEach(r => matrix[o][r] = 0);
});

let agree = 0;
let disagree = 0;
const disagreements = { valid_vs_invalid: [], invalid_vs_valid: [], samples: [] };

commonEmails.forEach(email => {
    const ours = normalizeOurs(ourMap.get(email));
    const rival = normalizeRival(rivalMap.get(email));
    
    if (!matrix[ours]) matrix[ours] = {};
    if (!matrix[ours][rival]) matrix[ours][rival] = 0;
    matrix[ours][rival]++;
    
    if (ours === rival) {
        agree++;
    } else {
        disagree++;
        if (ours === 'valid' && rival === 'invalid') {
            disagreements.valid_vs_invalid.push(email);
        } else if (ours === 'invalid' && rival === 'valid') {
            disagreements.invalid_vs_valid.push(email);
        }
        if (disagreements.samples.length < 20) {
            disagreements.samples.push({ email, ours, rival });
        }
    }
});

// Print confusion matrix
console.log('Confusion Matrix (rows=Ours, cols=MillionVerifier):');
console.log('');
const header = ''.padEnd(15) + categories.map(c => c.padStart(10)).join('') + '   | Total';
console.log(header);
console.log('─'.repeat(header.length));

categories.forEach(ours => {
    const row = categories.map(rival => {
        const val = (matrix[ours] && matrix[ours][rival]) || 0;
        return String(val).padStart(10);
    }).join('');
    const total = categories.reduce((s, r) => s + ((matrix[ours] && matrix[ours][r]) || 0), 0);
    console.log(`${ours.padEnd(15)}${row}   | ${total}`);
});

console.log('');
console.log(`Agreement:    ${agree}/${commonEmails.length}  (${(agree/commonEmails.length*100).toFixed(1)}%)`);
console.log(`Disagreement: ${disagree}/${commonEmails.length}  (${(disagree/commonEmails.length*100).toFixed(1)}%)`);

// Critical disagreements
console.log(`\n${'─'.repeat(70)}`);
console.log(`  CRITICAL DISAGREEMENTS`);
console.log(`${'─'.repeat(70)}\n`);

console.log(`We say VALID, they say INVALID: ${disagreements.valid_vs_invalid.length}`);
if (disagreements.valid_vs_invalid.length > 0) {
    console.log(`  Examples: ${disagreements.valid_vs_invalid.slice(0, 5).join(', ')}`);
}

console.log(`We say INVALID, they say VALID: ${disagreements.invalid_vs_valid.length}`);
if (disagreements.invalid_vs_valid.length > 0) {
    console.log(`  Examples: ${disagreements.invalid_vs_valid.slice(0, 5).join(', ')}`);
}

console.log(`\n${'─'.repeat(70)}`);
console.log(`  SAMPLE DISAGREEMENTS (first 20)`);
console.log(`${'─'.repeat(70)}\n`);

disagreements.samples.forEach(d => {
    const rivalRow = rivalMap.get(d.email);
    const rivalDetail = `quality=${rivalRow.quality}, result=${rivalRow.result}`;
    console.log(`  ${d.email}`);
    console.log(`    Ours: ${d.ours}  |  MV: ${d.rival} (${rivalDetail})`);
});

console.log(`\n${'='.repeat(70)}`);
console.log(`  DONE`);
console.log(`${'='.repeat(70)}\n`);
