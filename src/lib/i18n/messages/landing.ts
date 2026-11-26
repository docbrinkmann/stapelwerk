/** Marketing surface: landing page, docs page, auth screens, marketing header. */
export const landingEn = {
  // Marketing header
  'landing.navSignIn': 'Sign In',
  'landing.getStarted': 'Get Started',
  'landing.mainNavAria': 'Main navigation',
  'landing.toggleMobileMenu': 'Toggle mobile menu',
  'landing.closeMobileMenu': 'Close mobile menu',

  // Hero
  'landing.heroAria': 'Introduction',
  'landing.heroBadge': 'Open source · runs on your own hardware',
  'landing.heroTitle': 'Your Jellyfin + *arr media server, wired right the first time.',
  'landing.heroSubtitlePre':
    'Stapelwerk is a guided Docker stack composer that checks your stack before it ever boots — the VPN kill-switch verified by construction, no port collisions, no default secrets — and hands you a clean',
  'landing.heroSubtitlePost': 'you can run anywhere.',
  'landing.heroCtaStart': 'Start building',
  'landing.heroCtaCatalog': 'Browse the catalog',
  'landing.featureCatalogTitle': 'A curated catalog',
  'landing.featureCatalogBody':
    'Self-hostable services that ship with real image, environment and volume metadata — so the export actually starts.',
  'landing.featureChecksTitle': 'Checked as you build',
  'landing.featureChecksBody':
    'Port and volume conflicts flagged live, plus a resource budget that tells you whether it fits your Pi or server.',
  'landing.featureYoursTitle': 'Yours to keep',
  'landing.featureYoursBody':
    'A clean compose file you own — run it anywhere, or hand it straight to Coolify, Portainer, Dokploy or Openship.',

  // Landing footer
  'landing.footerTagline': 'Stapelwerk — a guided composer for self-hosted Docker stacks.',
  'landing.footerServices': 'Services',
  'landing.footerDocs': 'Docs',
  'landing.signIn': 'Sign in',
  'landing.footerImprint': 'Imprint',
  'landing.footerPrivacy': 'Privacy',

  // Docs / help page
  'landing.docsMetaTitle': 'Help & Docs — Stapelwerk',
  'landing.docsMetaDescription': 'How to compose, export and deploy a Docker stack with Stapelwerk.',
  'landing.docsTitle': 'Help & Docs',
  'landing.docsIntroPre':
    'Stapelwerk helps you compose a curated, compatibility-checked Docker stack and export a ready-to-run',
  'landing.docsIntroPost': '.',
  'landing.docsTocAria': 'On this page',
  'landing.docsNavGettingStarted': 'Getting started',
  'landing.docsNavCatalog': 'Service catalog',
  'landing.docsNavSupport': 'Getting help',
  'landing.docsStep1Browse': 'Browse the service catalog',
  'landing.docsStep1Middle': ' or start from a ',
  'landing.docsStep1Template': 'template in the Stack Builder',
  'landing.docsStep2':
    'Add the services you need to a stack. The builder flags port and volume conflicts as you go.',
  'landing.docsStep3':
    'Configure each service — environment variables, ports and volumes. Required secrets are generated for you.',
  'landing.docsStep4Pre': 'Export the generated',
  'landing.docsStep4Mid': ' plus an',
  'landing.docsStep4Post': ' and a deploy.sh, or hand it off to Portainer/Coolify/Dokploy/Openship.',
  'landing.docsStep5':
    'Optionally deploy to a remote host with the bundled deploy.sh — it runs on your machine and drives your server over your own SSH (we never hold your key) — or deploy directly to a Docker host from the stack\'s Deploy tab and watch live logs.',
  'landing.docsCatalogTitle': 'Understanding the service catalog',
  'landing.docsCatalogIntro':
    'The catalog is a curated set of self-hostable services grouped by category (databases, media, networking, monitoring, …). Each service ships with real image, environment and volume metadata so the exported compose file actually runs. When you add services, Stapelwerk checks:',
  'landing.docsCheckCompatTerm': 'Compatibility',
  'landing.docsCheckCompatBody':
    'warns about combinations that clash (e.g. two reverse proxies on the same port).',
  'landing.docsCheckBudgetTerm': 'Resource budget',
  'landing.docsCheckBudgetBody':
    'sums CPU/RAM so you can tell whether the stack fits your Pi or server.',
  'landing.docsCheckConfigTerm': 'Required configuration',
  'landing.docsCheckConfigBody':
    'surfaces the secrets and volumes a service needs to start cleanly.',
  'landing.docsSupportP1':
    "Every stack can generate its own README and troubleshooting notes from its Documentation view — that is the best place to start when a deployment misbehaves. Check the Deploy tab's live logs for the exact error from the Docker host.",
  'landing.docsSupportP2':
    "Still stuck? Review your service configuration for missing required variables, confirm the host has enough free memory for the stack, and make sure the target ports aren't already in use.",

  // 403 page
  'landing.forbiddenTitle': 'Access denied',
  'landing.forbiddenBody':
    'You don’t have permission to view this page. It may require an admin account, or you may need to sign in.',
  'landing.forbiddenHelp': 'Get help',
  'landing.forbiddenHome': 'Go home',

  // Sign-in page
  'landing.signinTitle': 'Sign in to Stapelwerk',
  'landing.signinSubtitle': 'Compose, manage and export your Docker stacks',
  'landing.signinErrorMissing': 'Please enter your email and password.',
  'landing.signinErrorInvalid': 'Invalid email or password. Please try again.',
  'landing.signinEmail': 'Email',
  'landing.signinEmailPlaceholder': 'you@example.com',
  'landing.signinPassword': 'Password',
  'landing.signinNoAccount': 'No account yet?',
  'landing.signinCreateAccount': 'Create one',
  'landing.signinForgot': 'Forgot your password?',
  'landing.signinPasswordSet': 'Password saved. You can sign in now.',
  // Sign-up, password reset, set password
  'landing.signupTitle': 'Create your account',
  'landing.signupSubtitle': 'Free: compose, check and export. We email you a link to confirm your address and choose a password.',
  'landing.signupName': 'Name (optional)',
  'landing.signupSubmit': 'Send confirmation link',
  'landing.signupSentTitle': 'Check your inbox',
  'landing.signupSentBody': 'If {email} can receive mail, a link is on its way. It works once and expires in 24 hours. Nothing arrived? Check your spam folder or send it again.',
  'landing.signupResend': 'Send again',
  'landing.signupDisabled': 'Sign-up is not enabled on this instance.',
  'landing.signupHaveAccount': 'Already have an account?',
  'landing.signupPrivacy': 'How we handle your data:',
  'landing.signupPrivacyLink': 'privacy policy',
  'landing.forgotTitle': 'Reset your password',
  'landing.forgotSubtitle': 'Enter your address and we email you a link to choose a new password.',
  'landing.forgotSubmit': 'Send reset link',
  'landing.forgotSentBody': 'If an account exists for {email}, a link is on its way. It works once and expires in 1 hour.',
  'landing.backToSignin': 'Back to sign in',
  'landing.setPasswordTitle': 'Choose your password',
  'landing.setPasswordSubtitle': 'At least 10 characters.',
  'landing.setPasswordNew': 'New password',
  'landing.setPasswordConfirm': 'Repeat password',
  'landing.setPasswordSubmit': 'Save and sign in',
  'landing.setPasswordMismatch': 'The passwords don’t match.',
  'landing.setPasswordTooShort': 'Use at least 10 characters.',
  'landing.setPasswordInvalid': 'This link is invalid or has expired. Request a new one.',
  'landing.setPasswordMissingToken': 'This page needs the link from your email.',
  'landing.requestNewLink': 'Request a new link',
  'landing.authEmailInvalid': 'Please enter a valid email address.',
  'landing.authErrorRateLimit': 'Too many attempts. Please wait a while and try again.',
  'landing.authErrorGeneric': 'Something went wrong. Please try again.',

  // Public compose check (/verify)
  'landing.verifyMetaTitle': 'Compose kill-switch check — Stapelwerk',
  'landing.verifyMetaDescription':
    'Paste your docker-compose.yml and see whether your download client is confined to the VPN kill-switch and the stack is safe to deploy. Runs in your browser, nothing is uploaded.',
  'landing.verifyTitle': 'Is your *arr stack leak-proof?',
  'landing.verifyIntro':
    'Paste your docker-compose.yml. Stapelwerk checks by construction whether the download client can only reach the internet through the VPN container, and whether the stack is safe to deploy. The file never leaves your browser.',
  'landing.verifyPlaceholder': 'services:\n  gluetun:\n    image: qmcgaw/gluetun:v3\n  qbittorrent:\n    network_mode: service:gluetun\n    …',
  'landing.verifyCheck': 'Check compose',
  'landing.verifyLoadExample': 'Load an example',
  'landing.verifyPrivacyNote': 'The check runs entirely in your browser. Nothing is uploaded or stored.',
  'landing.verifyInvalidYaml': 'That is not valid YAML, or it has no services: section.',
  'landing.verifyKillSwitchHeading': 'VPN kill-switch',
  'landing.verifyLimits':
    'What this does not check: IPv6 and DNS outside the compose model, and whether the tunnel actually holds at runtime. The static check verifies the wiring, not the running system.',
  'landing.verifyCtaBuilderPre': 'Want it wired right from the start?',
  'landing.verifyCtaBuilderLink': 'Compose a leak-proof media stack',
  'landing.verifyCtaReportPre': 'Need proof for your records?',
  'landing.verifyCtaReportLink': 'Get a signed report',
} as const

export const landingDe: Record<keyof typeof landingEn, string> = {
  // Marketing header
  'landing.navSignIn': 'Anmelden',
  'landing.getStarted': 'Jetzt starten',
  'landing.mainNavAria': 'Hauptnavigation',
  'landing.toggleMobileMenu': 'Menü öffnen/schließen',
  'landing.closeMobileMenu': 'Menü schließen',

  // Hero
  'landing.heroAria': 'Einführung',
  'landing.heroBadge': 'Open Source · läuft auf deiner eigenen Hardware',
  'landing.heroTitle': 'Dein Jellyfin + *arr Media-Server, beim ersten Mal richtig verkabelt.',
  'landing.heroSubtitlePre':
    'Stapelwerk ist ein geführter Docker-Stack-Composer, der deinen Stack prüft, bevor er je bootet — VPN-Kill-Switch by construction verifiziert, keine Port-Kollisionen, keine Default-Secrets — und dir eine saubere',
  'landing.heroSubtitlePost': 'gibt, die überall läuft.',
  'landing.heroCtaStart': 'Jetzt bauen',
  'landing.heroCtaCatalog': 'Katalog durchstöbern',
  'landing.featureCatalogTitle': 'Ein kuratierter Katalog',
  'landing.featureCatalogBody':
    'Self-hostbare Services mit echten Image-, Environment- und Volume-Metadaten — damit der Export wirklich startet.',
  'landing.featureChecksTitle': 'Geprüft, während du baust',
  'landing.featureChecksBody':
    'Port- und Volume-Konflikte werden live markiert, dazu ein Ressourcen-Budget, das dir zeigt, ob der Stack auf deinen Pi oder Server passt.',
  'landing.featureYoursTitle': 'Gehört dir',
  'landing.featureYoursBody':
    'Eine saubere Compose-Datei, die dir gehört — starte sie, wo du willst, oder übergib sie direkt an Coolify, Portainer, Dokploy oder Openship.',

  // Landing footer
  'landing.footerTagline': 'Stapelwerk — ein geführter Composer für self-hosted Docker-Stacks.',
  'landing.footerServices': 'Services',
  'landing.footerDocs': 'Doku',
  'landing.signIn': 'Anmelden',
  'landing.footerImprint': 'Impressum',
  'landing.footerPrivacy': 'Datenschutz',

  // Docs / help page
  'landing.docsMetaTitle': 'Hilfe & Doku — Stapelwerk',
  'landing.docsMetaDescription': 'Wie du mit Stapelwerk einen Docker-Stack zusammenstellst, exportierst und deployst.',
  'landing.docsTitle': 'Hilfe & Doku',
  'landing.docsIntroPre':
    'Stapelwerk hilft dir, einen kuratierten Docker-Stack mit Kompatibilitäts-Checks zusammenzustellen und eine startklare',
  'landing.docsIntroPost': ' zu exportieren.',
  'landing.docsTocAria': 'Auf dieser Seite',
  'landing.docsNavGettingStarted': 'Erste Schritte',
  'landing.docsNavCatalog': 'Service-Katalog',
  'landing.docsNavSupport': 'Hilfe bekommen',
  'landing.docsStep1Browse': 'Durchstöbere den Service-Katalog',
  'landing.docsStep1Middle': ' oder starte mit einem ',
  'landing.docsStep1Template': 'Template im Stack Builder',
  'landing.docsStep2':
    'Füge die Services, die du brauchst, einem Stack hinzu. Der Builder markiert Port- und Volume-Konflikte direkt beim Bauen.',
  'landing.docsStep3':
    'Konfiguriere jeden Service — Umgebungsvariablen, Ports und Volumes. Benötigte Secrets werden für dich generiert.',
  'landing.docsStep4Pre': 'Exportiere die generierte',
  'landing.docsStep4Mid': ' plus eine',
  'landing.docsStep4Post': ' und ein deploy.sh — oder übergib sie an Portainer/Coolify/Dokploy/Openship.',
  'landing.docsStep5':
    'Optional deployst du auf einen Remote-Host mit dem beigelegten deploy.sh — es läuft auf deinem Rechner und steuert deinen Server über dein eigenes SSH (wir halten nie deinen Key) — oder direkt vom Deploy-Tab auf einen Docker-Host, mit Live-Logs.',
  'landing.docsCatalogTitle': 'So funktioniert der Service-Katalog',
  'landing.docsCatalogIntro':
    'Der Katalog ist eine kuratierte Sammlung self-hostbarer Services, gruppiert nach Kategorie (Datenbanken, Medien, Netzwerk, Monitoring, …). Jeder Service bringt echte Image-, Environment- und Volume-Metadaten mit, damit die exportierte Compose-Datei wirklich läuft. Wenn du Services hinzufügst, prüft Stapelwerk:',
  'landing.docsCheckCompatTerm': 'Kompatibilität',
  'landing.docsCheckCompatBody':
    'warnt vor Kombinationen, die sich beißen (z. B. zwei Reverse Proxies auf demselben Port).',
  'landing.docsCheckBudgetTerm': 'Ressourcen-Budget',
  'landing.docsCheckBudgetBody':
    'summiert CPU/RAM, damit du siehst, ob der Stack auf deinen Pi oder Server passt.',
  'landing.docsCheckConfigTerm': 'Erforderliche Konfiguration',
  'landing.docsCheckConfigBody':
    'zeigt die Secrets und Volumes, die ein Service für einen sauberen Start braucht.',
  'landing.docsSupportP1':
    'Jeder Stack kann in seiner Dokumentations-Ansicht ein eigenes README samt Troubleshooting-Notizen generieren — der beste Startpunkt, wenn ein Deployment zickt. Den genauen Fehler vom Docker-Host siehst du in den Live-Logs im Deploy-Tab.',
  'landing.docsSupportP2':
    'Kommst du nicht weiter? Prüfe deine Service-Konfiguration auf fehlende Pflichtvariablen, stell sicher, dass der Host genug freien Arbeitsspeicher für den Stack hat, und dass die Ziel-Ports nicht schon belegt sind.',

  // 403 page
  'landing.forbiddenTitle': 'Zugriff verweigert',
  'landing.forbiddenBody':
    'Du hast keine Berechtigung für diese Seite. Eventuell brauchst du ein Admin-Konto oder musst dich erst anmelden.',
  'landing.forbiddenHelp': 'Zur Hilfe',
  'landing.forbiddenHome': 'Zur Startseite',

  // Sign-in page
  'landing.signinTitle': 'Anmelden bei Stapelwerk',
  'landing.signinSubtitle': 'Erstelle, verwalte und exportiere deine Docker-Stacks',
  'landing.signinErrorMissing': 'Bitte gib deine E-Mail-Adresse und dein Passwort ein.',
  'landing.signinErrorInvalid': 'E-Mail oder Passwort ist falsch. Bitte versuch es erneut.',
  'landing.signinEmail': 'E-Mail',
  'landing.signinEmailPlaceholder': 'name@beispiel.de',
  'landing.signinPassword': 'Passwort',
  'landing.signinNoAccount': 'Noch kein Konto?',
  'landing.signinCreateAccount': 'Konto erstellen',
  'landing.signinForgot': 'Passwort vergessen?',
  'landing.signinPasswordSet': 'Passwort gespeichert. Du kannst dich jetzt anmelden.',
  // Registrierung, Passwort zurücksetzen, Passwort festlegen
  'landing.signupTitle': 'Konto erstellen',
  'landing.signupSubtitle': 'Kostenlos: zusammenstellen, prüfen, exportieren. Wir schicken dir einen Link, mit dem du deine Adresse bestätigst und ein Passwort festlegst.',
  'landing.signupName': 'Name (optional)',
  'landing.signupSubmit': 'Bestätigungslink senden',
  'landing.signupSentTitle': 'Schau in dein Postfach',
  'landing.signupSentBody': 'Wenn {email} Mails empfangen kann, ist ein Link unterwegs. Er funktioniert einmal und läuft nach 24 Stunden ab. Nichts angekommen? Schau im Spam-Ordner nach oder sende ihn erneut.',
  'landing.signupResend': 'Erneut senden',
  'landing.signupDisabled': 'Die Registrierung ist auf dieser Instanz nicht aktiviert.',
  'landing.signupHaveAccount': 'Schon ein Konto?',
  'landing.signupPrivacy': 'Wie wir mit deinen Daten umgehen:',
  'landing.signupPrivacyLink': 'Datenschutzerklärung',
  'landing.forgotTitle': 'Passwort zurücksetzen',
  'landing.forgotSubtitle': 'Gib deine Adresse ein, wir schicken dir einen Link für ein neues Passwort.',
  'landing.forgotSubmit': 'Link senden',
  'landing.forgotSentBody': 'Wenn es ein Konto für {email} gibt, ist ein Link unterwegs. Er funktioniert einmal und läuft nach 1 Stunde ab.',
  'landing.backToSignin': 'Zurück zur Anmeldung',
  'landing.setPasswordTitle': 'Passwort festlegen',
  'landing.setPasswordSubtitle': 'Mindestens 10 Zeichen.',
  'landing.setPasswordNew': 'Neues Passwort',
  'landing.setPasswordConfirm': 'Passwort wiederholen',
  'landing.setPasswordSubmit': 'Speichern und anmelden',
  'landing.setPasswordMismatch': 'Die Passwörter stimmen nicht überein.',
  'landing.setPasswordTooShort': 'Bitte mindestens 10 Zeichen.',
  'landing.setPasswordInvalid': 'Dieser Link ist ungültig oder abgelaufen. Fordere einen neuen an.',
  'landing.setPasswordMissingToken': 'Diese Seite braucht den Link aus deiner E-Mail.',
  'landing.requestNewLink': 'Neuen Link anfordern',
  'landing.authEmailInvalid': 'Bitte gib eine gültige E-Mail-Adresse ein.',
  'landing.authErrorRateLimit': 'Zu viele Versuche. Bitte warte etwas und versuch es dann erneut.',
  'landing.authErrorGeneric': 'Etwas ist schiefgelaufen. Bitte versuch es erneut.',

  // Öffentlicher Compose-Check (/verify)
  'landing.verifyMetaTitle': 'Kill-Switch-Check für deine Compose-Datei — Stapelwerk',
  'landing.verifyMetaDescription':
    'Füge deine docker-compose.yml ein und sieh, ob dein Download-Client hinter dem VPN-Kill-Switch eingesperrt ist und der Stack sicher deploybar ist. Läuft in deinem Browser, nichts wird hochgeladen.',
  'landing.verifyTitle': 'Ist dein *arr-Stack leak-proof?',
  'landing.verifyIntro':
    'Füge deine docker-compose.yml ein. Stapelwerk prüft anhand der Konstruktion, ob der Download-Client das Internet nur über den VPN-Container erreichen kann und ob der Stack sicher deploybar ist. Die Datei verlässt deinen Browser nicht.',
  'landing.verifyPlaceholder': 'services:\n  gluetun:\n    image: qmcgaw/gluetun:v3\n  qbittorrent:\n    network_mode: service:gluetun\n    …',
  'landing.verifyCheck': 'Compose prüfen',
  'landing.verifyLoadExample': 'Beispiel laden',
  'landing.verifyPrivacyNote': 'Die Prüfung läuft vollständig in deinem Browser. Nichts wird hochgeladen oder gespeichert.',
  'landing.verifyInvalidYaml': 'Das ist kein gültiges YAML oder es fehlt der Abschnitt services:.',
  'landing.verifyKillSwitchHeading': 'VPN-Kill-Switch',
  'landing.verifyLimits':
    'Was nicht geprüft wird: IPv6 und DNS außerhalb des Compose-Modells, und ob der Tunnel zur Laufzeit wirklich hält. Die statische Prüfung verifiziert die Verkabelung, nicht das laufende System.',
  'landing.verifyCtaBuilderPre': 'Soll es von Anfang an richtig verkabelt sein?',
  'landing.verifyCtaBuilderLink': 'Leak-proof Media-Stack zusammenstellen',
  'landing.verifyCtaReportPre': 'Brauchst du einen Nachweis für deine Unterlagen?',
  'landing.verifyCtaReportLink': 'Signierten Report holen',
}
