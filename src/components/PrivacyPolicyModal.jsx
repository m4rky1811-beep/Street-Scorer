import React from 'react';
import { LegalEmailLink, LegalModalShell, LegalSection } from './LegalModalShell';
import { legalStyles } from '../utils/legalConstants';

const GOOGLE_PRIVACY_URL = 'https://policies.google.com/privacy';

export const PrivacyPolicyModal = ({ onClose, onBack }) => (
  <LegalModalShell
    title="Privacy Policy — Street Scorer"
    titleId="privacy-policy-title"
    onClose={onClose}
    onBack={onBack}
  >
    <LegalSection title="1. Introduction" first>
      <p style={legalStyles.text}>
        Welcome to Street Scorer (“App”, “we”, “our” or “us”). Street Scorer is a cricket scoring application that
        helps users record match scores, manage teams and players, organize tournaments, view match schedules, and
        track cricket statistics and achievements.
      </p>
      <p style={legalStyles.text}>
        This Privacy Policy explains how Street Scorer collects, uses, stores, discloses, and deletes personal
        information when you use the App and its related services.
      </p>
      <p style={legalStyles.text}>
        By using Street Scorer, you acknowledge this Privacy Policy. Where consent is legally required, we will
        request it separately before processing the relevant information.
      </p>
    </LegalSection>

    <LegalSection title="2. Information We Collect">
      <p style={legalStyles.text}>The information collected depends on the features you use.</p>

      <div style={legalStyles.subSection}>
        <h5 style={legalStyles.subHeading}>2.1 Google Sign-In Information</h5>
        <p style={legalStyles.text}>
          When you sign in using Google, we may receive the information authorized through Google&apos;s sign-in process,
          which may include:
        </p>
        <ul style={legalStyles.list}>
          <li>Your name.</li>
          <li>Your email address.</li>
          <li>Your Google account identifier.</li>
          <li>Your profile picture, if made available and used by the App.</li>
        </ul>
        <p style={legalStyles.text}>
          Street Scorer does not ask you to provide your Google password directly. Google handles authentication
          through its sign-in service.
        </p>
        <p style={legalStyles.text}>
          The exact information received depends on your sign-in configuration and the permissions you authorize.
        </p>
      </div>

      <div style={legalStyles.subSection}>
        <h5 style={legalStyles.subHeading}>2.2 Cricket and Match Information</h5>
        <p style={legalStyles.text}>When you create or participate in cricket activities, we may collect and store:</p>
        <ul style={legalStyles.list}>
          <li>Team names and player names.</li>
          <li>Player profile information and profile pictures, if provided.</li>
          <li>Match scores, runs, wickets, overs, extras and results.</li>
          <li>Batting, bowling and fielding statistics.</li>
          <li>Player rankings, points, achievements and MVP results.</li>
          <li>Match schedules, tournament information and organizer details.</li>
          <li>Cricket ground names, addresses and map coordinates entered by users.</li>
          <li>Other information submitted through match, team or tournament features.</li>
        </ul>
      </div>

      <div style={legalStyles.subSection}>
        <h5 style={legalStyles.subHeading}>2.3 Technical and Diagnostic Information</h5>
        <p style={legalStyles.text}>
          Depending on the services and software components used by the App, technical information may be processed,
          including:
        </p>
        <ul style={legalStyles.list}>
          <li>App version and device operating system.</li>
          <li>Technical logs and error reports.</li>
          <li>Security and diagnostic information.</li>
          <li>IP addresses or usage analytics, if collected by our infrastructure or service providers.</li>
        </ul>
        <p style={legalStyles.text}>We will update this policy if our actual data collection changes materially.</p>
      </div>

      <div style={legalStyles.subSection}>
        <h5 style={legalStyles.subHeading}>2.4 Location Information</h5>
        <p style={legalStyles.text}>
          Street Scorer may display cricket grounds using addresses or map coordinates provided by users or organizers.
        </p>
        <p style={legalStyles.text}>
          The App is intended to use ground-location information for displaying grounds and associating matches with
          venues. We do not intend to access your device&apos;s precise GPS location for this purpose.
        </p>
        <p style={legalStyles.text}>
          If a future feature requests device location access, we will update the relevant disclosures and request
          permission where required.
        </p>
      </div>
    </LegalSection>

    <LegalSection title="3. How We Use Information">
      <p style={legalStyles.text}>We use information for the following purposes:</p>
      <ul style={legalStyles.list}>
        <li>To authenticate users and manage accounts.</li>
        <li>To save and display match scores and scorecards.</li>
        <li>To create and manage teams, players and tournaments.</li>
        <li>To calculate cricket statistics, rankings, points and achievements.</li>
        <li>To display public match schedules, results and ground information.</li>
        <li>To synchronize information across supported devices.</li>
        <li>To maintain service reliability and protect against unauthorized activity.</li>
        <li>To respond to support requests and account-deletion requests.</li>
        <li>To comply with applicable legal obligations.</li>
      </ul>
      <p style={legalStyles.text}>
        We do not use personal information for purposes incompatible with this policy without obtaining any consent
        required by law.
      </p>
    </LegalSection>

    <LegalSection title="4. Public Match Scores and Player Information">
      <p style={legalStyles.text}>Street Scorer is designed to support public cricket scoring.</p>
      <p style={legalStyles.text}>
        Information associated with public matches, teams, tournaments and player statistics may be visible to other
        users and visitors. This may include player names, team names, scorecards, match results, statistics, rankings,
        achievements and ground details.
      </p>
      <p style={legalStyles.text}>
        Do not submit confidential information, private contact details or sensitive personal information into public
        cricket records.
      </p>
      <p style={legalStyles.text}>
        If you submit another person&apos;s information, you must have the necessary authorization or other lawful basis to
        do so. You should inform players as appropriate when their information will be publicly displayed.
      </p>
      <p style={legalStyles.text}>
        Public match records may be copied or shared by other users. We cannot guarantee that copies made independently
        by other users will be removed when a record is edited or deleted.
      </p>
    </LegalSection>

    <LegalSection title="5. Google Sign-In and Third-Party Services">
      <p style={legalStyles.text}>
        Street Scorer uses Google Sign-In for authentication. Google&apos;s processing of information is also governed by
        Google&apos;s applicable terms and privacy policy.
      </p>
      <p style={legalStyles.text}>
        The App uses a cloud database and may rely on third-party infrastructure providers for database hosting,
        authentication, backups, security, or application operation.
      </p>
      <p style={legalStyles.text}>
        These providers may process information on our behalf to provide their services, subject to applicable
        arrangements and laws.
      </p>
      <p style={legalStyles.text}>
        We will disclose additional relevant providers where necessary and update this policy if the App&apos;s
        data-sharing practices change.
      </p>
      <p style={legalStyles.text}>
        Google Privacy Policy:{' '}
        <a href={GOOGLE_PRIVACY_URL} target="_blank" rel="noopener noreferrer" style={legalStyles.link}>
          {GOOGLE_PRIVACY_URL}
        </a>
      </p>
    </LegalSection>

    <LegalSection title="6. Data Storage and Security">
      <p style={legalStyles.text}>
        Information is stored in a cloud database used to operate Street Scorer. Depending on the system
        configuration, service providers may also maintain logs, backups or other technical records.
      </p>
      <p style={legalStyles.text}>
        We take reasonable technical and organizational measures to protect information against unauthorized access,
        alteration, disclosure, loss and misuse.
      </p>
      <p style={legalStyles.text}>
        However, no internet transmission or storage system can be guaranteed to be completely secure.
      </p>
      <p style={legalStyles.text}>
        Access to information should be limited to what is reasonably necessary to operate, maintain and secure the App.
      </p>
    </LegalSection>

    <LegalSection title="7. Sharing and Disclosure">
      <p style={legalStyles.text}>We do not sell personal information.</p>
      <p style={legalStyles.text}>Information may be disclosed in the following circumstances:</p>
      <ul style={legalStyles.list}>
        <li><strong>Public cricket features:</strong> To users who view public matches, scorecards, player statistics or tournament records.</li>
        <li><strong>Service providers:</strong> To cloud database, authentication, hosting and other technical providers needed to operate the App.</li>
        <li><strong>Legal obligations:</strong> When disclosure is required by applicable law or a valid legal process.</li>
        <li><strong>Security and protection:</strong> When reasonably necessary to investigate fraud, prevent abuse, protect users or safeguard the App.</li>
        <li><strong>Business or service transfer:</strong> If ownership or operation of the service is transferred, subject to applicable law and appropriate safeguards.</li>
      </ul>
      <p style={legalStyles.text}>
        We do not disclose private account information to unrelated third parties for their own marketing purposes
        unless you authorize it or the disclosure is otherwise lawful.
      </p>
    </LegalSection>

    <LegalSection title="8. Advertising and Payments">
      <p style={legalStyles.text}>
        Street Scorer is currently intended to be free to use and does not intentionally collect payment information for
        paid subscriptions or purchases.
      </p>
      <p style={legalStyles.text}>
        This policy does not promise that the App will never introduce paid features. If monetization or advertising is
        introduced, we will update this policy and obtain any required consent or permissions before implementing
        relevant data processing.
      </p>
    </LegalSection>

    <LegalSection title="9. Data Retention">
      <p style={legalStyles.text}>
        We retain information for as long as reasonably necessary to provide Street Scorer, maintain match and
        tournament functionality, protect the service, resolve disputes and comply with applicable law.
      </p>
      <p style={legalStyles.text}>
        When an account-deletion request is completed, we will delete or anonymize personal information associated with
        the account, subject to applicable legal obligations and any narrowly necessary retention permitted by law.
      </p>
      <p style={legalStyles.text}>
        Public match records may require separate handling to preserve legitimate match history or tournament integrity.
        Where we retain or anonymize information instead of deleting it, we will do so only where permitted by applicable
        law and will explain the relevant basis when required.
      </p>
      <p style={legalStyles.text}>
        Backups and technical logs may persist for a limited period under the applicable retention schedule before being
        deleted or overwritten.
      </p>
    </LegalSection>

    <LegalSection title="10. Account Deletion">
      <p style={legalStyles.text}>
        You can request deletion of your Street Scorer account through the account-deletion option in the App or by
        emailing <LegalEmailLink />.
      </p>
      <p style={legalStyles.text}>
        When submitting an email request, use the email address associated with your account and include “Street Scorer
        Account Deletion Request” in the subject line. We may request reasonable verification to protect your account
        from unauthorized deletion.
      </p>
      <p style={legalStyles.text}>
        After verifying a valid request, we will process the deletion of the account and associated personal information
        in accordance with applicable law and our retention obligations.
      </p>
      <p style={legalStyles.text}>
        Deleting your Street Scorer account does not delete your Google account. You may also need to revoke Street
        Scorer&apos;s access through your Google Account settings if you wish to do so.
      </p>
      <p style={legalStyles.text}>
        Where required, we will provide an external account-deletion webpage in addition to the in-app option. That
        webpage will explain how to request deletion without requiring users to reinstall the App.
      </p>
    </LegalSection>

    <LegalSection title="11. Your Privacy Rights">
      <p style={legalStyles.text}>Subject to applicable law, you may have the right to:</p>
      <ul style={legalStyles.list}>
        <li>Request information about the personal data we process.</li>
        <li>Request correction or updating of inaccurate information.</li>
        <li>Request deletion of personal information.</li>
        <li>Withdraw consent where processing relies on consent.</li>
        <li>Raise a privacy concern or complaint.</li>
      </ul>
      <p style={legalStyles.text}>
        To exercise these rights, contact <LegalEmailLink />.
      </p>
      <p style={legalStyles.text}>
        We will handle requests within the time limits and procedures required by applicable law.
      </p>
    </LegalSection>

    <LegalSection title="12. Children's Privacy">
      <p style={legalStyles.text}>
        Street Scorer is not intended to collect personal information from children in violation of applicable law.
      </p>
      <p style={legalStyles.text}>
        Where a child&apos;s use of the App requires parental consent or other authorization, the required safeguards must be
        implemented before collecting or processing the relevant information.
      </p>
      <p style={legalStyles.text}>
        If you believe a child has provided personal information inappropriately, contact us so that we can review the
        situation and take appropriate action.
      </p>
    </LegalSection>

    <LegalSection title="13. International Processing">
      <p style={legalStyles.text}>
        Our cloud database or service providers may process or store information in locations outside your state or
        country, depending on their infrastructure and configuration.
      </p>
      <p style={legalStyles.text}>
        Where applicable, we will implement the safeguards and comply with the legal requirements that govern such
        processing.
      </p>
    </LegalSection>

    <LegalSection title="14. Changes to This Privacy Policy">
      <p style={legalStyles.text}>
        We may update this Privacy Policy when our services, data practices or legal obligations change.
      </p>
      <p style={legalStyles.text}>
        The updated policy will be published with a revised effective date. Where required, we will provide notice or
        obtain consent before the changes take effect.
      </p>
    </LegalSection>

    <LegalSection title="15. Contact and Privacy Complaints">
      <p style={legalStyles.text}>
        For privacy questions, data requests, complaints or account-deletion requests, contact:
      </p>
      <div style={{ ...legalStyles.infoCard, borderRadius: '10px', padding: '10px 12px' }}>
        <div><strong style={legalStyles.label}>Service:</strong> Street Scorer</div>
        <div><strong style={legalStyles.label}>Developer:</strong> Independent Developer</div>
        <div><strong style={legalStyles.label}>Email:</strong> <LegalEmailLink /></div>
      </div>
      <p style={legalStyles.text}>
        Please include enough information for us to understand and respond to your request, but do not email passwords
        or other unnecessary sensitive information.
      </p>
    </LegalSection>
  </LegalModalShell>
);
