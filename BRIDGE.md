# Deep Current connector bridge (Rumi / Muse)

Lets Don's Muse assistant work alongside Deep Current through a proper
connector. No PowerShell, no Tailscale, no windows to keep open, no secret
pasting: OAuth 2.0 authorization-code flow with dynamic client registration
(RFC 7591) and PKCE. Don approves once with a tap on the consent page; the
credential lives in Muse's Secure Vault. Tokens are issued by this server,
stored only as SHA-256 hashes, expire (access 7 days, refresh 90 days,
rotating), and can be revoked. Fail closed: no valid token, no access.
Kill switch: set `BRIDGE_DISABLED=1` in the environment.

## Safety model

- Prepare-only. The bridge can read summaries/activity, create and run
  background agents, and prepare drafts. It has **no send/approve endpoint
  and no payment actions**. Nothing sends without the owner approving the
  exact draft in Deep Current.
- Consent is owner-only: the authorizing account must be signed in with
  Google as a Deep Current owner account (Don's personal account or the
  Deep Current business account, deepcurrentaiofficial@gmail.com). If the
  consent page is opened in a browser/webview without the owner's session
  cookie, it offers **Sign in with Google** and returns straight to the
  same preserved authorize request (client/state/PKCE intact) to tap
  Approve — no re-opening the connection link, no loop.
- Scopes: `bridge:read`, `bridge:prepare` (least privilege).
- Rate limits: 120 bridge calls/minute per connection; registration and
  token endpoints limited per IP.
- Audit log: every bridge/OAuth call is recorded (method, path, action,
  status; never secrets), viewable via `GET /api/bridge/activity`.
- Honest labeling unchanged: models are GPT-OSS 120B/20B; Premium is
  $4.99/month or $49.99/year.

## OAuth endpoints

- `GET /.well-known/oauth-authorization-server` — metadata
- `POST /oauth/register` — dynamic client registration (https redirect
  URIs only; http allowed for localhost)
- `GET /oauth/authorize` — consent page (owner Google sign-in required)
- `POST /oauth/authorize` — approve/deny (CSRF nonce, 10-minute expiry)
- `POST /oauth/token` — `authorization_code` (+ PKCE S256) and
  `refresh_token` (rotating) grants; client auth `client_secret_basic`,
  `client_secret_post`, or `none`
- `POST /oauth/revoke` — revokes all tokens for that client+user

## Bridge API (Bearer token)

- `GET /api/bridge/status` — service, account, agent/draft/due/unpaid counts
- `GET /api/bridge/business/summary` — profile, team, due customers, open
  documents, agents, pending draft previews, recent activity
- `GET /api/bridge/agents` — agents + activity
- `POST /api/bridge/agents` — create a background agent
  `{purpose, kind?, schedule?, name?, config?}`
- `POST /api/bridge/agents/run` — `{agentKey}` or `{agentKey:"all"}`;
  prepare-only, drafts wait for owner approval
- `GET /api/bridge/drafts` — pending draft previews
- `POST /api/bridge/drafts` — prepare a draft:
  `{kind:"team_email", recipients:[{email,name}], subject, body}` or
  `{kind:"meeting", recipients, title, startISO, durationMin?, tz?,
  location?, agenda?}` or `{kind:"task", title, body}`; `toTeam:true`
  adds the saved team list. Returns the exact preview the owner approves.
- `GET /api/bridge/activity` — agent runs + bridge audit log

Unauthenticated calls return `401`. Unknown paths return `404` with the
endpoint list. There is intentionally no approve/send or payment endpoint.

## Connecting from Muse

Registered as the custom connector `custom.deep-current` with
`credentials.request_api_access`: provider `deep-current`,
api_hosts `["deep-current.onrender.com"]`, auth_scheme `oauth2_code`,
issuer_domain `deep-current.onrender.com`,
authorization_url `https://deep-current.onrender.com/oauth/authorize`,
token_url `https://deep-current.onrender.com/oauth/token`,
registration_url `https://deep-current.onrender.com/oauth/register`,
revoke_url `https://deep-current.onrender.com/oauth/revoke`,
token_endpoint_auth_method `none` (public client, PKCE S256 mandatory; no client secret exists to enter),
scopes `bridge:read bridge:prepare`.
Don taps the connect card, approves on the Deep Current consent page
(choose **Always allow** where offered). The server also seeds a pre-registered public client,
`deep-current-muse-connector` (client IDs are not secrets; PKCE S256, the
exact Muse callback redirect, and owner-only consent provide the security),
so activation never requires registering an app or pasting credentials. If a
manual sheet ever asks for a Client ID, that exact value is the one to enter;
there is no client secret. Dynamic registration responses are RFC
7591-complete, including `registration_access_token` and
`registration_client_uri`. Rumi calls the bridge through
the helper at
`~/workspace/custom-connectors/custom.deep-current/bin/deep_current.py`.
