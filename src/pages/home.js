import { renderUniversalDrop } from '../components/universal-drop.js';
import { categories, tools } from '../tools-data.js';
import './home.css';

const pdfSections = ['All', 'Workflows', 'Organize PDF', 'Optimize PDF', 'Convert PDF', 'Edit PDF', 'PDF Security', 'PDF Intelligence'];
const countLabel = count => count + (count === 1 ? ' tool' : ' tools');

export function renderHome() {
  const id = (window.location.hash.slice(2) || '');
  const category = categories.find(item => item.id === id);
  if (category) return renderCategory(category);

  const counts = new Map();
  for (const tool of tools) counts.set(tool.category, (counts.get(tool.category) || 0) + 1);
  return `
    <main>
      <section class="hero">
        <h1 id="heroTitle">Every <span class="gradient">tool</span> you need<br>right here. right now.</h1>
        ${renderUniversalDrop()}
      </section>
      <section class="home-browse" aria-labelledby="browse-categories">
        <div class="home-browse-header">
          <h2 id="browse-categories">Browse tools by category</h2>
          <a class="btn btn-secondary" href="#/all">View all ${tools.length} tools</a>
        </div>
        <ul class="home-category-grid">
          ${categories.filter(category => category.id !== 'all').map(category => `
            <li>
              <a class="home-category" href="#/${category.id}">
                <span class="home-category-icon" aria-hidden="true">${category.icon}</span>
                <span><strong>${category.name}</strong><small>${countLabel(counts.get(category.id) || 0)}</small></span>
                <span class="home-category-arrow" aria-hidden="true">›</span>
              </a>
            </li>
          `).join('')}
        </ul>
      </section>
    </main>`;
}

function renderCategory(category) {
  const { id, name, icon } = category;
  const list = id === 'all' ? tools : tools.filter(tool => tool.category === id);
  return `
    <main class="tools-section" id="toolsSection">
      <div class="tools-category" data-category="${id}" id="cat-${id}">
        <div class="tools-category-header">
          <div class="cat-icon ${id}" aria-hidden="true">${icon}</div>
          <h1>${name}</h1>
          <span class="cat-count" id="catCount" role="status">${countLabel(list.length)}</span>
        </div>

        ${id === 'pdf' ? `
          <div class="tool-section-pills-wrap">
            <div class="tool-section-pills" id="pdfSectionPills" role="group" aria-label="PDF tool types">
              ${pdfSections.map((section, index) => `
                <button type="button" class="tool-section-pill ${index === 0 ? 'active' : ''}"
                  data-section="${section}" aria-pressed="${index === 0}">${section}</button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <div class="category-filter">
          <label for="category-search">Filter ${id === 'all' ? 'tools' : 'this category'}</label>
          <input id="category-search" type="search" placeholder="Type a tool name or task" autocomplete="off" aria-controls="toolsGrid">
        </div>
        <p class="category-empty" hidden>No tools match. Try a different search or select another filter.</p>

        <div class="tools-grid" id="toolsGrid">
          ${list.map(tool => `
            <a class="tool-card ${tool.category}-tool"
              href="#/tool/${tool.id}" data-nav="/tool/${tool.id}" data-section="${tool.section || ''}"
              data-workflow="${Boolean(tool.isWorkflow)}" data-category="${tool.category}">
              <div class="tool-card-icon" aria-hidden="true">${tool.icon}</div>
              <h2>${tool.name}</h2>
              <p>${tool.desc}</p>
            </a>
          `).join('')}
        </div>
      </div>
    </main>`;
}

window.addEventListener('page-rendered', () => {
  const filter = document.getElementById('category-search');
  if (!filter) return;
  const pills = [...document.querySelectorAll('#pdfSectionPills .tool-section-pill')];
  const cards = [...document.querySelectorAll('#toolsGrid .tool-card')].map(element => ({
    element,
    text: (element.dataset.nav + ' ' + element.dataset.category + ' ' + element.textContent).toLowerCase().replaceAll('-', ' '),
  }));
  const count = document.getElementById('catCount');
  const empty = document.querySelector('.category-empty');
  let section = 'All';

  function applyFilters() {
    const terms = filter.value.toLowerCase().trim().split(/[\s-]+/).filter(Boolean);
    let shown = 0;
    for (const { element, text } of cards) {
      const inSection = section === 'All' || (section === 'Workflows' ? element.dataset.workflow === 'true' : element.dataset.section === section);
      const match = inSection && terms.every(term => text.includes(term));
      element.hidden = !match;
      if (match) shown++;
    }
    count.textContent = countLabel(shown);
    empty.hidden = shown > 0;
  }

  filter.addEventListener('input', applyFilters);
  for (const pill of pills) {
    pill.addEventListener('click', () => {
      section = pill.dataset.section;
      for (const button of pills) {
        button.classList.toggle('active', button === pill);
        button.setAttribute('aria-pressed', String(button === pill));
      }
      applyFilters();
    });
  }
});

