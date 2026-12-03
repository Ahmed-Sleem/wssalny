# Master Project Blueprint: Wssalny Student Pickup Authentication (Egypt)

## 1. Product summary

**Product name:** Wssalny (the repository's project name; no Arabic brand spelling is assumed here).

A parent-focused web and mobile service that lets a student confirm, in seconds, that the adult arriving to collect them is currently authorized by the family. The student app displays the result of that check, and the primary parent receives an update when the app approves a pickup authorization.

The service is intended to make everyday pickup changes easier—such as a different driver, relative, or other trusted person—without repeated paper requests. It also gives families a record of app-approved pickup events. It is an authentication and notification service, not a school, a custody authority, a physical identity-checking service, or proof that a student has left campus.

**Important distinction:** The app can report that its authentication succeeded. Only the school controls its own release process. A partner school agrees to recognize the app's authentication as part of that process; a school that has not partnered may not accept it.

## 2. Audience and problem

### Primary audience

Parents and guardians of school students in Egypt, initially including families at private, national, and international schools. The original audience examples include New Cairo/Tagamoa, Sheikh Zayed, 6th of October, Maadi, Nasr City, and Alexandria. These are examples, not limits on who may download or use the app.

### Problems addressed

- Families sometimes change drivers or need a relative to collect a student at short notice.
- Existing school notification and approval processes can be slow or paper-heavy.
- Parents want timely information about which authorized person was associated with an app-approved pickup event.
- Families want to manage recurring and temporary pickup permissions from their phones.

The product should communicate convenience and visibility without claiming to eliminate kidnapping, custody disputes, unauthorized release, or all risk.

## 3. Roles and access

- **Primary parent / family administrator:** Creates the family profile and manages authorized pickup people and passes. The primary parent receives pickup notifications.
- **Second parent:** When added, has the same family-management rights as the primary parent.
- **Student:** Must have the student app on their phone and uses it to scan the authorized adult's changing QR code. The student app displays the authentication result.
- **Regular pickup person:** A parent, relative, or driver with a continuing permission; the family may set a recurring arrangement or schedule.
- **Temporary guest:** A person granted a time-limited pickup pass, for example an aunt or uncle. The guest can see only their own pass and its result, not the student's broader pickup history.
- **Partner school:** Agrees to recognize the app's authentication in its own pickup process. The school retains control of physical release and its own safeguarding procedures.

The first family account is the primary administrator in the current concept. This app role is not proof of legal guardianship. The app does not decide custody or determine which adult has legal authority; disputes and the school's recognition of family permissions are handled through the partner school's agreed process and are outside the app's adjudication role.

## 4. Core experience

### A. Family setup

1. A parent creates a family account and adds the student.
2. The parent pairs the student's phone with the student app.
3. The parent adds the second parent, if applicable, and regular pickup people.
4. The family can then issue a temporary pass when a one-off pickup is needed.

The demo's example setup uses an Egyptian mobile number and phone verification. School-specific onboarding and the process for resolving duplicate or disputed family claims must be agreed with each partner school; first registration alone must not be presented as legal verification.

### B. Regular pickup

1. The authorized adult opens their pass in the app.
2. The adult's app shows a QR code that changes automatically.
3. The student scans that QR code with the student app.
4. The app reports whether the pickup authorization is approved and displays the authorized adult's name.
5. On approval, the primary parent receives a notification and an app pickup event is recorded.
6. At partner schools, staff follow the school's agreed process for recognizing the student's authentication result and releasing the student.

The selected demo model is student-scans-adult-QR, followed by a visible green authentication result. The green screen is an app result, not proof that a physical handover or campus exit occurred. The app currently records the event when QR authorization succeeds, per the product decision; copy must not describe that event as independently verified departure.

### C. Temporary or emergency pickup

A parent creates a pass for a named guest and shares it, including by WhatsApp. The concept supports one-time and time-bounded permissions (examples include a day, a week, or a month), and regular/ongoing permissions for continuing arrangements. The guest does not need to install the full app; the shared experience may open in a browser.

The guest identity-check method, link-forwarding protection, and exact expiry/reuse policy remain to be finalized. Do not claim that a forwarded link is identity-proof or that a guest's physical identity has been checked by the app.

### D. Permission changes

A family administrator can add, edit, or revoke a pickup person's permission in the app. The app should reflect changes in its authentication result. Do not promise instantaneous revocation during a network outage until the behavior is defined and verified.

## 5. School participation and scope

- Anyone may download and use the app.
- Families can use app features even if their school has not partnered.
- Only partner schools have agreed to use or recognize the app's authentication.
- At a non-partner school, the school may not know the app and may refuse to release a student based on its result. The app cannot require or guarantee school acceptance.
- Partner schools agree to incorporate the authentication into their existing pickup process. The app is not a replacement for school staff, school release authority, or school safeguarding procedures.
- No dedicated school hardware or staff app is part of the current demo decision. The visible green result is the proposed school-facing signal.

## 6. Product decisions captured so far

- **Platforms:** Web and mobile app experience.
- **Student device:** The student app is required; the supported flow is for students who have it on their phone.
- **QR direction:** The authorized adult displays the changing QR; the student scans it.
- **Pickup event:** Record an app pickup event and notify the primary parent when QR authorization succeeds.
- **Second parent:** Full family-admin access when added.
- **Notifications:** Send pickup notifications to the primary parent; show the adult's name and event time in the notification.
- **History:** Keep pickup event history indefinitely. Authorized pickup people may see history; a temporary guest sees only their own pass/result.
- **Location:** Event-level only; no tracking of the adult after leaving. The concept does not require continuous route tracking.
- **Trial:** Thirty days from family signup.
- **After trial:** App features are locked until the family subscribes. The owner-set subscription price is EGP 199 per month. The plan structure, payment provider, and any additional commercial terms remain undecided.
- **Languages:** Arabic and English for the intended product release. Arabic requires an appropriate right-to-left experience.
- **Support:** School handles student/guardian authorization and physical release processes; the app team handles account, subscription, and app issues, with incidents escalated between them as appropriate.
- **Student refusal / physical identity checking:** Outside the app's scope; the school is responsible for its authentication and release arrangement.
- **School departure/transfer:** Current choice is to leave access active if a student leaves or transfers; this needs to be clearly understood in the school agreement and family experience.
- **Marketing:** Market to parents. Preserve the proposed Egypt-focused channels: parent Facebook/WhatsApp groups, parent-to-parent referrals, driver referrals, and school-gate promotion. Use the actual target cities and school categories as broad examples, not an exclusive rollout limit.
- **School commercial terms:** No school-specific fee is set; the family subscription price is EGP 199 per month.

## 7. Business and launch framing

The business is parent-oriented, with school partnerships enabling schools to recognize app authentication. Families may download the product independently, while the value at the gate depends on whether their school has agreed to accept the authentication.

The family trial lasts 30 days from signup. After the trial, app features are unavailable until the family subscribes. The owner-set family subscription price is EGP 199 per month. Plan details beyond this price, payment methods, school fees, and referral rewards are not finalized here.

Marketing should lead with flexible pickup management, easier last-minute changes, and timely app updates. Safety can be discussed carefully as a motivation, not as a guarantee. Do not promise “always safe,” guaranteed release, verified physical identity, or that an app event proves the child left the school.

## 8. Data, privacy, and trust commitments to review

These are current owner choices and need clear disclosure before launch:

- Pickup event history is retained indefinitely.
- Lock-screen notifications show the pickup person's name and event time.
- Authorized pickup people can view history, while temporary guests are limited to their own pass/result.
- No ongoing trip/location tracking is intended.
- Family/admin status in the app is not legal custody verification.

Because the product concerns minors and pickup events, the final privacy notice, consent and school agreement must explain what is recorded, who can see it, how access ends, and what happens when a student changes school. Keeping access active after school departure should not be presented as a school endorsement for the new school.

## 9. Marketing outline

### Parent acquisition channels from the supplied concept

1. Parent Facebook groups, school-specific WhatsApp groups, and local parent communities.
2. Parent-to-parent sharing and referral promotion (reward terms to be set later).
3. Referrals from private carpool, bus, and driver communities.
4. School-gate awareness during back-to-school periods, where permitted by the school.

### Message examples

- “Plans changed? Share a pickup pass with someone you trust.”
- “Know when the app approves a pickup.”
- “Your school decides whether it accepts the app's authentication. Check school participation before relying on it.”

Avoid fear-led claims that exploit custody conflicts, and never imply that the app itself decides who legally may collect a child.

## 10. Demo website content rules

The static demo is a concept presentation, not an operating pickup service. It should:

- Use the Wssalny project name and parent/student/adult flow without claiming a real account can be created.
- Explain that the adult displays the changing QR and the student scans it.
- Describe the green screen as an app authentication result, not a confirmed physical handover.
- Clearly distinguish partner schools from non-partner schools.
- State the 30-day family trial and owner-set price of EGP 199 per month; do not imply this static demo can create accounts or accept payment.
- Avoid unconfirmed claims about offline verification, biometrics proving identity, GPS tracking, dead-battery recovery, or guaranteed school acceptance.
- Keep the supplied illustrations as assets and use accessible image descriptions.

## 11. Open items intentionally not decided

These topics are not silently assumed to be solved and are excluded from firm marketing promises:

- How a temporary guest is bound to their identity and protected from a forwarded link.
- The exact method and time window for QR validity, one-time-use enforcement, revocation, and duplicate scans.
- What the family and school do when a student or adult has no working phone, the student phone is dead, or the gate has no internet.
- How a school authorizes the initial family account, handles duplicate student claims, and updates custody-related restrictions.
- How the app distinguishes authorization approval from actual physical handover or departure. The current notification/event decision is approval-time, not a verified exit.
- How access should be closed or transferred when a student leaves a partner school, given the current choice to keep it active.
- Exact retention controls, consent and legal/privacy requirements for minors and indefinitely retained event history.
- Additional subscription plans, payment providers, and school commercial terms; the current price is EGP 199 per month.
- Arabic/English copy and RTL behavior for the production product.

These are documented open items, not requests for another round of questions. They should be resolved before implementation or public claims depend on them.
