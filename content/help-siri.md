# Ask Siri if Smokey is up

Say "Hey Siri, is Smokey up" with the phone in your pocket and hear the answer in your helmet. It works with the phone locked. No app, no account, two steps in the Shortcuts app.

The answer is one sentence:

- **Smokey's up. One bird in the air.**
- **All clear. Nothing up.**
- **No fresh read. Status unknown.** Our feeds went quiet. Treat it as unknown, not as clear.

## Build the shortcut

1. Open the **Shortcuts** app and tap **+**.
2. Search actions for **Get Contents of URL** and add it. Set the URL to `https://smokysignal.app/api/status.say`. Leave the method on **GET**.
3. Search for **Speak Text** and add it below. It picks up **Contents of URL** on its own.
4. Tap the name at the top, choose **Rename**, and call it **Is Smokey up**. Siri answers to that name.
5. Tap **Done**.

Try it: "Hey Siri, is Smokey up."

Want it to work locked? In iPhone **Settings** › **Siri**, turn on **Allow Siri When Locked**. Pair your coms first and Siri talks through them.

## Only your region

Add `?region=` and an id to count only birds inside that area, for example:

`https://smokysignal.app/api/status.say?region=puget_sound`

The ids are listed on the [widget page](/embed/help). Leave it off for the whole state.

## Only your road

Add `?road=` and a road id to count only birds within five miles of that road. The answer says how many more are up elsewhere:

`https://smokysignal.app/api/status.say?road=sr-410`

- **All clear on SR-410. One more up elsewhere.**
- **Smokey's up near SR-410. One bird within five miles.**

Road ids: `i-5`, `i-405`, `i-90`, `sr-167`, `sr-512`, `sr-16`, `sr-18`, `sr-410`, `us-2`, `us-101-hood-canal`. Only the road id leaves your phone, never your position.

## When your coms connect

Hear a short brief the moment the helmet pairs: status, any Smokey circling, and the field weather, in under ten seconds.

1. In **Shortcuts**, tap **Automation** › **New Automation** › **Bluetooth**.
2. Choose your coms unit (Cardo, Sena, whatever pairs), set **Is Connected**, and pick **Run Immediately**.
3. Add **Get Contents of URL** with `https://smokysignal.app/api/brief.say`, then **Speak Text**.
4. Tap **Done**.

It reads something like: **All clear on I-5. Boeing Field: ceiling 1,200 overcast, wind 18 gusting 26.** Add `?road=` to the brief too.

On Android, make a Routine with the starter **When a Bluetooth device connects** (or a Tasker profile on the coms' Bluetooth connection) and the same fetch-then-say step.

## Android and Google Assistant

1. Open the **Google** app, tap your picture, then **Settings** › **Google Assistant** › **Routines** › **New**.
2. Starter: **When I say** "is Smokey up".
3. Action: **Try adding your own**, then type `Read this aloud: https://smokysignal.app/api/status.say`. Some phones need an HTTP Shortcuts or Tasker step instead: fetch the URL and pass the reply to Say.
4. Save, then try it.

## Quick check

- Open `https://smokysignal.app/api/status.say` in a browser. You should see one sentence.
- Siri says "I don't know how to help": rename the shortcut to exactly what you say.
- Siri says nothing locked: turn on **Allow Siri When Locked**.

More ways in: [iPhone setup](/help/iphone), [Relay](/relay) for Discord and webhooks, and the [Help](/help) page.
