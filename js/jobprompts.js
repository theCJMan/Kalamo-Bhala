// The text jobs' instruction texts (/summarise, /past, /present, /future) and summary lengths, in one place for the
// desktop (textjobs.js) and the phone (tools/build_mobile.py copies this file into the phone app as js/jobprompts.js),
// so the two always send the same requests. Plain data: no imports.

export const tensePrompt = (tense) => `Rewrite the text in the <text> tags below in the ${tense} tense. Change only what the change of tense needs: ` +
  'keep the wording, point of view, voice, names, paragraphs and Markdown formatting (headings, *italics*, **bold**, lists, ' +
  'scene breaks) exactly as they are. Speech inside quotation marks keeps its own tenses. ' +
  'Reply with the rewritten text only, with no comments before or after it.';

export const JOBS = {
  summarise: { name: 'Summarise', kind: 'summary', purpose: 'general', aliases: ['summarize'],
    hint: '/summarise · a summary of the selection, a document, a folder or the project',
    prompt: 'Summarise the text in the <text> tags below. Cover the main events, the characters involved, what they decide and ' +
      'what changes, in the order it happens. Write plain prose in the present tense and add nothing that is not in the text. ' +
      'Reply with the summary only.' },
  past: { name: 'Past tense', kind: 'tense', tense: 'past', purpose: 'editing',
    hint: '/past · rewrite the selection, a document, a folder or the project in the past tense', prompt: tensePrompt('past') },
  present: { name: 'Present tense', kind: 'tense', tense: 'present', purpose: 'editing',
    hint: '/present · rewrite in the present tense', prompt: tensePrompt('present') },
  future: { name: 'Future tense', kind: 'tense', tense: 'future', purpose: 'editing',
    hint: '/future · rewrite in the future tense', prompt: tensePrompt('future') },
};

export const LENGTHS = [
  ['short', 'Short (one paragraph)', 'one paragraph of at most 120 words'],
  ['medium', 'Medium (about 300 words)', 'about 250 to 400 words'],
  ['long', 'Detailed (about a tenth of the text)', 'about a tenth of the length of the text, with a short paragraph for each scene or section'],
];

/** The temperature of a tense rewrite (DECISIONS 17: 0.3, no length limit). */
export const TENSE_TEMPERATURE = 0.3;
