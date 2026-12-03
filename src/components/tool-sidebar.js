import { categories, tools } from '../tools-data.js';
import './tool-sidebar.css';

const counts = new Map();
for (const tool of tools) counts.set(tool.category, (counts.get(tool.category) || 0) + 1);

export function renderToolSidebar() {
  const route = window.location.hash.slice(1) || '/';
  const activeTool = route.startsWith('/tool/') ? tools.find(tool => route === '/tool/' + tool.id) : null;
  const categoryId = activeTool?.category || route.slice(1);
  const onHome = route === '/';
  const onPrivacy = route === '/privacy';

  return `<aside class="tool-sidebar" aria-label="Toolbox navigation">
    <nav aria-label="Browse toolbox">
      <a class="tool-sidebar-link${onHome ? ' is-current' : ''}" href="#/" ${onHome ? 'aria-current="page"' : ''}>
        <span class="tool-sidebar-icon" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/></svg>
        </span>
        <span>Home</span>
      </a>
      <h2 id="tool-sidebar-categories">Tool categories</h2>
      <ul aria-labelledby="tool-sidebar-categories">
        ${categories.map(category => {
          const active = category.id === categoryId;
          const current = active ? (activeTool ? 'location' : 'page') : '';
          return `<li>
            <a class="tool-sidebar-link${active ? ' is-current' : ''}" href="#/${category.id}" ${current ? 'aria-current="' + current + '"' : ''}>
              <span class="tool-sidebar-icon" aria-hidden="true">${category.icon}</span>
              <span>${category.name}</span>
              <small aria-label="${category.id === 'all' ? tools.length : counts.get(category.id) || 0} tools">${category.id === 'all' ? tools.length : counts.get(category.id) || 0}</small>
            </a>
          </li>`;
        }).join('')}
      </ul>
    </nav>
    <a class="tool-sidebar-privacy${onPrivacy ? ' is-current' : ''}" href="#/privacy" ${onPrivacy ? 'aria-current="page"' : ''}>Privacy</a>
  </aside>`;
}
