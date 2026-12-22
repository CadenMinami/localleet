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

## Keep the server running

The phone can only sync, get hints, or check your streak while the server is running on the Mac. To run it in the background from now on, with no terminal window:

```sh
make install-service
```

It starts at login and restarts if it stops. `make uninstall-service` turns it off. A sleeping Mac still can't answer, so keep it plugged in if you want the phone to reach it.

## Get a daily reminder

A web app on an iPhone can't schedule its own notifications. So the phone's Shortcuts app does the timing, and asks the Mac one question: is today's practice done?

The Mac answers at `/api/reminder` with one line of text. It is `done` when today's goal is met. Otherwise it is a sentence such as `5-day streak. One problem today keeps it going.` Try it on the Mac:

```sh
curl http://localhost:8000/api/reminder
```

Set up the automation on the phone:

1. Open **Shortcuts**, go to the **Automation** tab, and tap **+**.
2. Choose **Time of Day**. Set the time (for example 6:00 PM) and **Daily**. Choose **Run Immediately**, then **Next**.
3. Tap **New Blank Automation**.
4. Add the action **Get Contents of URL**. Set the URL to your Tailscale address followed by `/api/reminder`, such as `https://your-mac.your-tailnet.ts.net/api/reminder`.
5. Add the action **If**. Set it to: **Contents of URL** · **is not** · `done`.
6. Inside the If, add **Show Notification**. Tap its text and pick the **Contents of URL** variable. Set the title to `leetlocal`.
7. Tap **Done**.

To test it, open the automation and tap the play button. Before you solve a problem you get the notification. After you solve one and the phone has synced, you get nothing.

Things to know:

- Tailscale must be connected on the phone when the automation runs.
- If the Mac is asleep or out of reach, the request fails. Shortcuts then shows its own "couldn't connect" message in place of the reminder.
- The Mac decides what "today" is, by its own clock.

[Back to the README](../README.md)
