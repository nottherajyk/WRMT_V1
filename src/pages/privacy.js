export function renderPrivacy() {
  return `<main class="tool-page">
    <div class="tool-page-header"><h1>Privacy</h1><p class="tool-desc">How Where Are My Tools handles your inputs.</p></div>
    <div class="v2-workbench v2-privacy-page">
      <h2>V2 toolbox</h2>
      <p>The 168 V2 entries process files, text, passwords, and generated results in your browser. Request generators only produce example code. The code runs when you take it to your own environment.</p>
      <h2>Tools that contact other services</h2>
      <ul>
        <li>Social link tools may send the submitted URL or media ID to the source platform, site API, or third-party download and proxy services. Some preview images also load from the source platform.</li>
        <li>Acrobat Link Downloader sends the share URL to the site API, which uses it to retrieve the document from Adobe.</li>
        <li>MP3 to Text sends selected audio to Groq or OpenAI when you choose that provider. The browser mode downloads a model and code from external hosts and processes audio locally.</li>
        <li>Some legacy PDF tools fetch their processing code from a CDN.</li>
      </ul>
      <h2>Site resources</h2>
      <p>The site uses Google Fonts and Vercel Analytics. Requests to those services can include your IP address and standard browser metadata. Vercel Analytics receives page usage information.</p>
    </div>
  </main>`;
}
