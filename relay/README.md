# DSH Bots push relay

Notifications for the DSH Bots app go through this relay, because a computer running Bots cannot hold Apple's or
Google's push keys. To the computer, a phone is a [Web Push](https://www.rfc-editor.org/rfc/rfc8030) endpoint on this
relay. Each notification is encrypted for that phone (RFC 8291) and signed by the computer that sends it (VAPID,
RFC 8292). The relay passes the ciphertext on to APNs (iOS) or FCM (Android) and never sees what it says. It keeps no
access log, only the endpoints: device token, platform, the computer's public key, and timestamps.

The public instance is `https://dshbots.cclsp.top`. The protocol is the same as open-super-agent's relay, plus FCM.

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/v1/endpoints` | `{ platform: 'ios' \| 'android', token, env?: 'production' \| 'sandbox' (iOS), vapid }` | `201 { id, secret, endpoint }` |
| PUT | `/v1/endpoints/<id>` | `{ token?, env?, vapid? }`, `Authorization: Bearer <secret>` | `200 { id, endpoint }` |
| DELETE | `/v1/endpoints/<id>` | `Authorization: Bearer <secret>` | `204` |
| POST | `/w/<id>` | a Web Push message: `Content-Encoding: aes128gcm`, `TTL`, `Urgency`, `Topic`, `Authorization: vapid t=…, k=…` | `201`; `404` unknown, `410` the device is gone |
| GET | `/healthz` | – | `{ ok, apns, fcm }` |

What the phone receives:

- **iOS**: an alert with `mutable-content`, `{ e: <ciphertext, base64>, s: <endpoint id> }`. The app's Notification Service Extension decrypts it.
- **Android**: a data message with the same `e` and `s`.

Limits: 60 pushes a minute and 2000 a day per endpoint, 600 a minute per address, 10 registrations a minute and 100 a
day per address, 20 endpoints per device token, at most 2900 bytes a message. An endpoint unused for 90 days is removed.

## Running it

Node 24 or newer, with no dependencies:

```sh
RELAY_ORIGIN=https://push.example.com \
APNS_KEY_FILE=/secrets/AuthKey.p8 APNS_KEY_ID=… APNS_TEAM_ID=… APNS_TOPIC=com.kadaliao.dshbots \
FCM_SERVICE_ACCOUNT=/secrets/firebase.json \
RELAY_DB=/data/relay.db PORT=8792 node relay/main.mjs
```

Put it behind a TLS proxy that sets `X-Forwarded-For`. Without `APNS_*`, iOS pushes answer 502; without
`FCM_SERVICE_ACCOUNT`, Android pushes do. To make Bots use another relay, set `DSH_BOTS_PUSH_RELAY` for Harness. The
app's bundle id and push keys must be your own then.

`compose.yaml` here runs it in `node:24-alpine`, with the secrets and the database in `/opt/dshbots-relay`.
