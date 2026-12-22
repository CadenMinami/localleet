# What was checked by hand

A record of the end-to-end checks run in real browsers. The automated tests run on every push; see the CI badge in the README.

Checked on Dec 14, 2026, with the Mac server on `localhost:8000` and two separate browser profiles standing in for a phone (390 px wide, touch) and a laptop:

- First launch showed the checklist; 14 imported problems reached the Mac.
- Phone offline: the app opened from its offline copy, ran Python, passed 9/9 on Valid Parentheses, and saved the rating.
- Laptop offline at the same time: passed 8/8 on Min Stack.
- Both back online: both review sheets showed both solves with the same due dates.
- A "just give me the code" request to `/api/hint` was declined. With the model unreachable, `/api/hint` returned 503 and the app said "Hints need your Mac. Everything else still works."
- A new build replaced the open page by itself.

Still to do on the real phone, once Tailscale is set up: install from the home screen and repeat the offline round trip.

[Back to the README](../README.md)
