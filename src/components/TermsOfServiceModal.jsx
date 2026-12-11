import React from 'react';
import { LegalEmailLink, LegalModalShell, LegalSection } from './LegalModalShell';
import { legalStyles } from '../utils/legalConstants';

export const TermsOfServiceModal = ({ onClose, onBack }) => (
  <LegalModalShell
    title="Terms & Conditions — Street Scorer"
    titleId="terms-of-service-title"
    onClose={onClose}
    onBack={onBack}
  >
    <LegalSection title="1. Acceptance of Terms" first>
      <p style={legalStyles.text}>
        These Terms &amp; Conditions govern your use of Street Scorer and its related services.
      </p>
      <p style={legalStyles.text}>
        By accessing or using the App, you agree to these Terms and our Privacy Policy. If you do not agree, you must
        discontinue use of the App.
      </p>
      <p style={legalStyles.text}>
        If you are not legally permitted to agree to these Terms, you may use the App only with the authorization or
        supervision required by applicable law.
      </p>
    </LegalSection>

    <LegalSection title="2. Description of Services">
      <p style={legalStyles.text}>Street Scorer is a cricket scoring application that may provide:</p>
      <ul style={legalStyles.list}>
        <li>Live and manual cricket scoring.</li>
        <li>Match schedules, scorecards and match history.</li>
        <li>Team and player management.</li>
        <li>Tournament creation and organization.</li>
        <li>Player performance statistics.</li>
        <li>Rankings, points, achievements and MVP calculations.</li>
        <li>Cricket ground and venue information.</li>
        <li>Public sharing and viewing of match results.</li>
      </ul>
      <p style={legalStyles.text}>Features may change over time as the App is improved.</p>
    </LegalSection>

    <LegalSection title="3. User Accounts and Google Sign-In">
      <p style={legalStyles.text}>You may need to sign in with Google to access certain features.</p>
      <p style={legalStyles.text}>
        You agree to provide accurate information, protect access to your account and notify us if you suspect
        unauthorized use.
      </p>
      <p style={legalStyles.text}>
        You must not impersonate another person, misrepresent your identity or use an account without authorization.
      </p>
      <p style={legalStyles.text}>
        You are responsible for activity carried out through your account, subject to applicable law and any
        responsibility attributable to us.
      </p>
      <p style={legalStyles.text}>
        Google Sign-In is provided through Google&apos;s authentication services and is also subject to Google&apos;s applicable
        terms.
      </p>
    </LegalSection>

    <LegalSection title="4. Match Scoring and Results">
      <p style={legalStyles.text}>
        Street Scorer provides tools for recording and displaying cricket match information. Users and organizers are
        responsible for entering and verifying accurate scores, wickets, overs, player details and match results.
      </p>
      <p style={legalStyles.text}>
        We aim to provide reliable scoring functionality but cannot guarantee that all user-entered information will be
        accurate, complete or available at all times.
      </p>
      <p style={legalStyles.text}>
        Corrections, synchronization problems, technical failures or changes to recorded data may affect scorecards and
        statistics.
      </p>
      <p style={legalStyles.text}>
        For official competitions, decisions by authorized umpires, tournament organizers and applicable governing bodies
        take precedence over information displayed in the App.
      </p>
    </LegalSection>

    <LegalSection title="5. Teams, Players and Tournaments">
      <p style={legalStyles.text}>Users who create or manage teams, players, matches or tournaments must:</p>
      <ul style={legalStyles.list}>
        <li>Have appropriate authority to create and manage the relevant records.</li>
        <li>Provide accurate schedules, team details and match results.</li>
        <li>Respect other people&apos;s privacy, intellectual property and legal rights.</li>
        <li>Follow applicable cricket rules and tournament requirements.</li>
        <li>Avoid misleading listings, fraudulent competitions or unauthorized use of another person&apos;s identity.</li>
      </ul>
      <p style={legalStyles.text}>
        Tournament organizers are responsible for their competition rules, player eligibility, scheduling, disputes and
        official decisions.
      </p>
      <p style={legalStyles.text}>
        Street Scorer does not automatically become the organizer or governing authority of a tournament merely because
        the tournament is listed in the App.
      </p>
    </LegalSection>

    <LegalSection title="6. Public Scores and User Content">
      <p style={legalStyles.text}>Street Scorer supports public match scores and cricket-related information.</p>
      <p style={legalStyles.text}>
        By submitting match records, team details, player statistics, tournament information or other content, you
        acknowledge that the information may be visible to other users where the relevant feature is public.
      </p>
      <p style={legalStyles.text}>You must not submit unlawful, defamatory, abusive, misleading or unauthorized content.</p>
      <p style={legalStyles.text}>
        You retain any rights you hold in your submitted content. You grant us a non-exclusive, worldwide, royalty-free
        permission to host, store, reproduce, process and display that content as reasonably necessary to operate,
        maintain and provide the App.
      </p>
      <p style={legalStyles.text}>
        This permission continues only as necessary for the stated purposes and any lawful retention. It does not
        transfer ownership of your content to us.
      </p>
      <p style={legalStyles.text}>
        You are responsible for ensuring that you have the necessary rights or permissions to submit content about other
        people.
      </p>
    </LegalSection>

    <LegalSection title="7. Player Statistics, Rankings and MVP">
      <p style={legalStyles.text}>
        Statistics, points, rankings, achievements and MVP awards are calculated using the data recorded in the App and
        the scoring rules implemented in it.
      </p>
      <p style={legalStyles.text}>
        Results may change if scores are corrected, match data is updated or calculation rules change.
      </p>
      <p style={legalStyles.text}>
        Unless expressly stated otherwise, these features are informational and do not constitute official
        certification, endorsement or ranking by a cricket governing body.
      </p>
      <p style={legalStyles.text}>
        We do not guarantee that a particular player will receive a specific ranking, achievement or award.
      </p>
    </LegalSection>

    <LegalSection title="8. Acceptable Use">
      <p style={legalStyles.text}>You must not:</p>
      <ul style={legalStyles.list}>
        <li>Manipulate match scores or player statistics deceptively.</li>
        <li>Use the App for unlawful, fraudulent or harmful purposes.</li>
        <li>Harass, threaten, impersonate or unlawfully defame another person.</li>
        <li>Upload malware or attempt unauthorized access to accounts, databases or systems.</li>
        <li>Interfere with the App&apos;s operation or another user&apos;s access.</li>
        <li>Infringe intellectual property or privacy rights.</li>
        <li>Reverse-engineer, copy or exploit protected parts of the App except where permitted by applicable law.</li>
        <li>Circumvent security measures or misuse the App to distribute spam.</li>
      </ul>
      <p style={legalStyles.text}>
        We may investigate suspected violations and take proportionate action, including removing content, restricting
        features or suspending an account, subject to applicable law.
      </p>
    </LegalSection>

    <LegalSection title="9. Intellectual Property">
      <p style={legalStyles.text}>
        The Street Scorer name, branding, interface, original graphics, software and other protected materials are owned
        by or licensed to the relevant rights holders.
      </p>
      <p style={legalStyles.text}>
        You may not reproduce, redistribute, modify or commercially exploit these materials without permission, except
        where permitted by applicable law.
      </p>
      <p style={legalStyles.text}>
        Third-party names, logos, trademarks and other protected materials remain the property of their respective
        owners.
      </p>
    </LegalSection>

    <LegalSection title="10. Free Service and Future Changes">
      <p style={legalStyles.text}>Street Scorer is currently offered as a free service.</p>
      <p style={legalStyles.text}>
        We do not currently require payment to use the App&apos;s standard features. If paid features, subscriptions or
        other charges are introduced in the future, the applicable price and terms will be disclosed before purchase.
      </p>
      <p style={legalStyles.text}>
        We may update, improve, suspend or discontinue features where reasonably necessary for maintenance, security,
        technical, operational or legal reasons. We will respect applicable legal requirements and consumer rights.
      </p>
    </LegalSection>

    <LegalSection title="11. Third-Party Services">
      <p style={legalStyles.text}>
        The App may depend on Google Sign-In, cloud hosting, database services, mapping services or other third-party
        technology.
      </p>
      <p style={legalStyles.text}>
        These services may be subject to their own terms, availability and privacy practices.
      </p>
      <p style={legalStyles.text}>
        We are not responsible for independent third-party services to the extent permitted by law. This provision does
        not exclude any responsibility that cannot legally be excluded.
      </p>
    </LegalSection>

    <LegalSection title="12. Availability and Technical Issues">
      <p style={legalStyles.text}>
        We aim to keep Street Scorer available and functional, but uninterrupted access cannot be guaranteed.
      </p>
      <p style={legalStyles.text}>
        Network failures, device limitations, maintenance, software defects, service-provider outages or other
        circumstances may affect the App.
      </p>
      <p style={legalStyles.text}>
        Users should independently verify important scores and retain any records needed for official competitions.
      </p>
    </LegalSection>

    <LegalSection title="13. Account Suspension and Deletion">
      <p style={legalStyles.text}>
        You may stop using Street Scorer and request account deletion through the App or by emailing <LegalEmailLink />.
      </p>
      <p style={legalStyles.text}>
        We may restrict or suspend access where reasonably necessary to address serious violations, fraud, security
        risks, unlawful conduct or legal obligations.
      </p>
      <p style={legalStyles.text}>
        Where required by law, we will provide appropriate notice or an opportunity to resolve the issue.
      </p>
      <p style={legalStyles.text}>
        Account deletion and retention of associated information will be handled according to our Privacy Policy and
        applicable law.
      </p>
    </LegalSection>

    <LegalSection title="14. Disclaimer">
      <p style={legalStyles.text}>
        To the extent permitted by law, Street Scorer is provided on an “as available” basis.
      </p>
      <p style={legalStyles.text}>
        We do not guarantee that the App will be free from all errors, uninterrupted, compatible with every device or
        capable of preserving every record in every circumstance.
      </p>
      <p style={legalStyles.text}>
        Street Scorer is a scoring and information tool. Unless explicitly stated, it is not an official cricket
        governing body, umpire or independent verifier of match results.
      </p>
      <p style={legalStyles.text}>
        Nothing in these Terms excludes consumer rights or legal protections that cannot lawfully be excluded.
      </p>
    </LegalSection>

    <LegalSection title="15. Limitation of Liability">
      <p style={legalStyles.text}>
        To the extent permitted by applicable law, we are not liable for indirect or consequential losses arising from
        the use or inability to use the App, including losses related to inaccurate user-entered data, temporary outages
        or unavailable records.
      </p>
      <p style={legalStyles.text}>
        This provision does not exclude or limit liability where such exclusion or limitation is prohibited by law,
        including mandatory consumer rights and remedies.
      </p>
    </LegalSection>

    <LegalSection title="16. Indemnity">
      <p style={legalStyles.text}>
        To the extent permitted by applicable law, you are responsible for claims and losses arising directly from your
        unlawful use of the App, material violations of these Terms or infringement of another person&apos;s rights.
      </p>
      <p style={legalStyles.text}>
        This provision does not make you responsible for losses attributable to our own conduct where applicable law does
        not permit such allocation.
      </p>
    </LegalSection>

    <LegalSection title="17. Privacy">
      <p style={legalStyles.text}>
        Your use of Street Scorer is also governed by our Privacy Policy, which explains the handling of account
        information, public cricket records, cloud-stored data and deletion requests.
      </p>
      <p style={legalStyles.text}>
        You can contact <LegalEmailLink /> for privacy questions or requests.
      </p>
    </LegalSection>

    <LegalSection title="18. Changes to These Terms">
      <p style={legalStyles.text}>
        We may revise these Terms as our services or legal requirements change.
      </p>
      <p style={legalStyles.text}>
        Updated Terms will be published with a revised effective date. Where required, we will notify users or obtain
        consent before material changes take effect.
      </p>
    </LegalSection>

    <LegalSection title="19. Governing Law and Disputes">
      <p style={legalStyles.text}>
        These Terms are subject to the applicable laws of India, including mandatory consumer protections.
      </p>
      <p style={legalStyles.text}>
        Disputes will be addressed through the courts or dispute-resolution mechanisms with lawful jurisdiction. Nothing
        in these Terms prevents you from exercising a right or remedy that cannot legally be waived.
      </p>
    </LegalSection>

    <LegalSection title="20. Contact Information">
      <p style={legalStyles.text}>For questions about these Terms, contact:</p>
      <div style={{ ...legalStyles.infoCard, borderRadius: '10px', padding: '10px 12px' }}>
        <div><strong style={legalStyles.label}>App Name:</strong> Street Scorer</div>
        <div><strong style={legalStyles.label}>Developer:</strong> Independent Developer</div>
        <div><strong style={legalStyles.label}>Email:</strong> <LegalEmailLink /></div>
      </div>
    </LegalSection>
  </LegalModalShell>
);
