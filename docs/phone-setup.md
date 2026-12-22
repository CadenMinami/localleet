# Use it on your phone

How to reach the Mac server from a phone and install the app for offline use. Do the [Quickstart](../README.md#quickstart) on the Mac first.

The phone reaches the Mac through [Tailscale](https://tailscale.com), a private network between your own devices. The app also needs HTTPS before a phone will store it for offline use, and Tailscale gives you that.

1. Install Tailscale on the Mac and the phone, and sign in to the same account on both.
2. In the Tailscale admin console, under **DNS**, turn on **MagicDNS** and **HTTPS Certificates**.
3. With `make serve` running, expose it to your devices only (not the internet):

   ```sh
   tailscale serve --bg 8000
   ```

   If `tailscale` isn't found, the Mac app keeps it at `/Applications/Tailscale.app/Contents/MacOS/Tailscale`. This prints an address like `https://your-mac.your-tailnet.ts.net`. It keeps running in the background and survives restarts; `tailscale serve reset` turns it off.
4. On the phone, open that address in Safari and choose **Share → Add to Home Screen**.
5. Open it once from the home screen while connected, so it can download Python (about 14 MB). From then on it works without a connection.

When you build a new version on the Mac, open devices pick it up automatically the next time they open the app.

[Back to the README](../README.md)
