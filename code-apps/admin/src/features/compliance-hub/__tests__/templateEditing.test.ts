// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { cleanTemplateHtml } from '../services/complianceLogic';

function bodyOf(html: string): HTMLElement {
  const root = document.createElement('body');
  root.setAttribute('contenteditable', 'true');
  root.innerHTML = html;
  return root;
}

describe('cleanTemplateHtml', () => {
  it('keeps the formatting, links, images and placeholders of the message', () => {
    const html = '<div dir="ltr" style="font-size:9pt"><p><strong>Hello {{UserFullName}}</strong>, see <a href="https://aka.ms/CopilotStudioKit">the guide</a>.</p><img src="data:image/png;base64,AAAA" alt="Logo"></div>';

    expect(cleanTemplateHtml(bodyOf(html))).toBe(html);
  });

  it('removes scripts, event handlers and script links that could be pasted into the editor', () => {
    const root = bodyOf('<p onclick="alert(1)">Hi</p><script>alert(1)</script><a href="javascript:alert(1)">x</a><a href="data:text/html,x">y</a><iframe src="https://example.com"></iframe>');

    expect(cleanTemplateHtml(root)).toBe('<p>Hi</p><a>x</a><a>y</a>');
    expect(root.querySelector('script')).not.toBeNull();
  });
});
