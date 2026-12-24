# lights

An uptime/system status/monitoring platform meant to look like a good view. Blinkenlichten-as-landscape.

Originally meant to replicate the experience of looking across a valley out west and seeing flickering city lights in the distance, or watching traffic on roads on the other side of river valleys in the Appies.

## Run it

`npm ci`, then run lights against the estate in a gitignored `lights.toml`
(`lights.example.toml` is the documented shape). A source names its
credentials, which the server resolves from the environment at startup — so a
Beszel hub with open API rules, which accept any token, needs only a
placeholder:

```sh
LIGHTS_BESZEL_TOKEN='open-rules' npm run dev
```

'open-rules' is a placeholder, not a secret — lights merely refuses a source
that names none. The view lands at http://localhost:3000; the aquarium is the
default scene and `?theme=valley` draws the night valley. The server holds
source credentials. Unconfigured, it is LAN-only with no auth — do not expose
it beyond the LAN. lights can be shared beyond it, though: an opt-in SSO gate
(design.md §Auth) turns on with `LIGHTS_OIDC_ISSUER`.
