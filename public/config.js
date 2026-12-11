// Edit these values, then redeploy. Nothing here is secret.
window.ZAKAH_CONFIG = {
  // Your Muslims in Need fundraising page. Leave empty to hide the donate buttons.
  fundraiserUrl: 'https://www.launchgood.com/v4/campaign/wahaj_c7__sabeel_fundraising_for_gaza_orphans',
  // Shown on the donate button, e.g. "Give with Wahaj".
  organiserName: 'Wahaj',
  charityName: 'Muslims in Need',
  charityNumber: '1158317',
  appealName: 'Gaza Orphans fundraiser',
  // Only set to true once Muslims in Need (or LaunchGood) confirms gifts through this page
  // can be given and ring-fenced as zakah. Until then the page tells donors to check first.
  zakahConfirmed: false,
  // Optional: fundraising goal progress shown under the donate button.
  fundraiserGoal: null, // e.g. 10000
  fundraiserRaised: null, // e.g. 2350 (update by hand)
  // Contact for privacy requests (shown on the privacy page).
  privacyEmail: '',
  // Optional Cloudflare Turnstile site key to stop bots using the email form.
  turnstileSiteKey: '',
  defaultCurrency: 'GBP',
  // Scholar sign-off badge. Only set approved: true once the scholar has signed off the
  // review pack. The badge then shows in the header and under the result.
  scholarReview: { approved: false, name: '', date: '' }, // e.g. { approved: true, name: 'Sheikh Ahmad', date: 'December 2026' }
  // "Verified by" line on the welcome screen. Until a name is set it reads "Follows National
  // Zakat Foundation guidance". logo is optional (a path like 'img/partner.svg'), url too.
  verifiedBy: { name: '', logo: '', url: '' }, // e.g. { name: 'Masjid Al-Noor', logo: 'img/al-noor.svg', url: 'https://…' }
  // Conversation mode ("Chat with me"): people describe everything in their own words and can
  // ask questions as they go; Claude gathers the facts, the engine applies the rules. Needs
  // ANTHROPIC_API_KEY on Netlify. If the AI is unavailable, the chat falls back to step by step.
  // Set false to offer step by step only.
  freeTextEntry: false,
  // Email buttons ("Email me my breakdown"). Keep false until Brevo is set up on Netlify
  // (BREVO_API_KEY, SENDER_EMAIL); then set true.
  emailEnabled: false,
  // Which end screen people see after the questions: 'a' Receipt, 'b' Statement, 'c' Impact.
  // (On localhost a switcher at the bottom lets you flip between them.)
  endScreen: 'a',
  // What a gift achieves, from the fundraiser's giving levels: £480 sponsors one orphan for a
  // year. Shown next to the person's zakah ("enough to sponsor 2 orphans"). null hides it.
  impactPerYear: 480,
  // Real photo of an open hand: Pexels photo 7592365 by Varun Kumar Gaba (Pexels licence:
  // free for commercial use, no credit required). Saved at public/img/hands.jpg, cropped.
  // handsLanding is where coins land, as % across and down the photo.
  handsImage: 'img/hands.jpg',
  handsLanding: { x: 43, y: 52 },
};
