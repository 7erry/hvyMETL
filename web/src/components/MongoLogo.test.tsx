import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MongoLogo } from './MongoLogo';

describe('MongoLogo architecture link', () => {
  it('opens the hosted diagram in dark mode', () => {
    const html = renderToStaticMarkup(createElement(MongoLogo));
    expect(html).toContain('aria-label="Architecture diagram"');
    expect(html).toContain('href="/architecture?theme=dark"');
    expect(html).toContain('src="/studio-architecture-icon.png"');
  });

  it('links BSONic and BSONLog beside the logo', () => {
    const html = renderToStaticMarkup(createElement(MongoLogo));
    expect(html).toContain('aria-label="BSONic"');
    expect(html).toContain('href="https://github.com/7erry/BSONic"');
    expect(html).toContain('src="/bsonic-logo.png"');
    expect(html).toContain('aria-label="BSONLog"');
    expect(html).toContain('href="https://github.com/7erry/BSONLog"');
    expect(html).toContain('src="/bsonlog-logo.png"');
    expect(html).toContain('rel="noreferrer"');
  });
});
