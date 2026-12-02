import { renderV2Tool, bindV2Tool } from '../v2/tool-ui.js';
import './v2-tool-page.css';
import { categories, tools } from '../tools-data.js';
import { imageToolHandler } from '../tools/image-tools.js';
import { pdfToolHandler } from '../tools/pdf-tools.js';
import { socialToolHandler } from '../tools/social-tools.js';
import { textToolHandler } from '../tools/text-tools.js';
import { audioToolHandler } from '../tools/audio-tools.js';
import { enhanceToolHandler } from '../tools/image-enhance-tool.js';

const socialPrivacy = 'This tool can send the media URL or ID to the source platform or a download or proxy service.';
const privacyNotes = {
  'acrobat-downloader': 'This tool sends the Acrobat share URL to the site API and Adobe.',
  'mp3-to-text': 'Cloud transcription sends selected audio to Groq or OpenAI. Local transcription downloads a model and runs it in your browser.',
};

export function renderToolPage(toolId) {
  const tool = tools.find(t => t.id === toolId);
  if (!tool) return `<div class="tool-page"><h1>Tool not found</h1><p><a href="#/">Go back home</a></p></div>`;

  const category = categories.find(item => item.id === tool.category);
  if (tool.definition) queueMicrotask(() => bindV2Tool(tool));
  const privacy = privacyNotes[tool.id] || (tool.category === 'social' && !tool.definition ? socialPrivacy : '');

  let toolContent = '';
  if (tool.definition) toolContent = renderV2Tool(tool);
  else if (tool.id === 'enhance-image') toolContent = enhanceToolHandler(tool);
  else if (tool.category === 'image') toolContent = imageToolHandler(tool);
  else if (tool.category === 'pdf') toolContent = pdfToolHandler(tool);
  else if (tool.category === 'audio') toolContent = audioToolHandler(tool);
  else if (tool.category === 'social') toolContent = socialToolHandler(tool);
  else if (tool.category === 'text') toolContent = textToolHandler(tool);

  return `
    <main class="tool-page">
      <div class="tool-page-header">
        <nav class="breadcrumb" aria-label="Breadcrumb navigation">
          <a class="breadcrumb-item" href="#/">Home</a>
          <span class="breadcrumb-separator">›</span>
          <a class="breadcrumb-item" href="#/${tool.category}" data-nav="/${tool.category}">${category?.name || 'Tools'}</a>
          <span class="breadcrumb-separator">›</span>
          <span class="breadcrumb-item breadcrumb-current">${tool.name}</span>
        </nav>
        <h1>${tool.icon} ${tool.name}</h1>
        <p class="tool-desc">${tool.desc}</p>
      </div>
      ${privacy ? '<p class="v2-legacy-privacy">' + privacy + ' <a href="#/privacy">Privacy details</a></p>' : ''}
      ${toolContent}
    </main>
  `;
}
