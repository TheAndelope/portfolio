import React from 'react';
import { XPWindow } from './XPWindow';
import { VISITOR_ENDPOINT } from '../data/visitors';

interface PrivacyWindowProps {
  onClose: () => void;
  onFocus?: () => void;
  zIndex?: number;
}

const Section: React.FC<{ heading: string; children: React.ReactNode }> = ({ heading, children }) => (
  <div style={{ marginBottom: 12 }}>
    <div style={{ fontSize: 13, fontWeight: 700, color: '#003c74', marginBottom: 3 }}>{heading}</div>
    <div style={{ fontSize: 13, color: '#444', lineHeight: 1.5 }}>{children}</div>
  </div>
);

export const PrivacyWindow: React.FC<PrivacyWindowProps> = ({ onClose, onFocus, zIndex }) => (
  <XPWindow
    title="privacy"
    icon="portfolio.ico"
    onClose={onClose}
    onMouseDown={onFocus}
    resizable
    scrollable
    style={{
      position: 'fixed',
      bottom: '14vh',
      right: '4vw',
      width: 'min(420px, 92vw)',
      zIndex,
    }}
    bodyStyle={{ maxHeight: 'min(420px, 56vh)' }}
  >
    <Section heading="the short version">
      This is a personal portfolio. It does not ask you to sign in, it does not run ads, and it
      does not sell anything - so there is very little to collect and nothing to sell.
    </Section>

    <Section heading="what is collected">
      A visit counter records that a page view happened, along with the date. That is what powers
      the graph in the <em>stats</em> window. It is aggregate only: no names, no email addresses,
      no cross-site tracking, and no advertising cookies.
    </Section>

    <Section heading="how the counter avoids counting you twice">
      So that a reload is not a second visit, the server hashes your IP address and browser
      together with the current date and a secret, and keeps only that hash for 48 hours. Because
      the date is part of the hash, the same visitor produces an unrelated value tomorrow - there
      is nothing that can follow you from one day to the next, and your IP address is never
      written down. If your browser sends &ldquo;Do Not Track&rdquo; or Global Privacy Control,
      nothing is recorded at all.
    </Section>

    <Section heading="third parties">
      The site is hosted on Vercel, which keeps standard server access logs. Some pages embed
      links to GitHub, LinkedIn, itch.io and similar sites; following one of those links puts you
      under that site&apos;s privacy policy, not this one.
    </Section>

    <Section heading="content">
      Writing, code and images here are &copy; {new Date().getFullYear()} Andy Duong and shared
      under CC BY-NC 4.0 unless a project says otherwise. Feel free to borrow ideas - a link back
      is appreciated.
    </Section>

    <Section heading="questions">
      <a href="mailto:hi@andyduong.dev">hi@andyduong.dev</a>
    </Section>

    <p style={{ fontSize: 11, color: '#888', margin: 0 }}>
      Counter endpoint: <code>{VISITOR_ENDPOINT}</code>
    </p>
  </XPWindow>
);
