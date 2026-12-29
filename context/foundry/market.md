---
title: Party Market
status: active
last_modified: 2026-12-29
tags: [foundry, module, pentaryn-stash, pentaryn-dropbin, shop, market, party]
---

# The party market (in `pentaryn-stash`)

**Read this when:** a shop has no Buy button, somebody asks how to wish for something, sell something or buy, "Buy all of this" is grey, a hero or their gold is missing from the market or the Party tab, the last buy should be taken back, or shop prices should go up or down for the whole map. **Not this file:** sharing, carrying and looting things → [`stash.md`](stash.md) · pinning a character to a player → [`pins.md`](pins.md) · code, flags, how a buy is made safe → [the stash's README](../../foundry/module/pentaryn-stash/README.md) and [dropbin's](../../foundry/module/pentaryn-dropbin/README.md) (the shop window) · why it is built this way → `../plans/party-market-2026-12/`.

## At the table

The party buys together. Everybody wishes, everybody may sort, and **one press buys all of it** out of one sum of money. It works at any time, from any map, alone, with the others offline.

1. **Say who is in.** Alt+S → **Party** tab: a tick for every hero in the party. Anybody may change any tick. Who is ticked counts, wherever they are; who is not is as if not there, and nothing of theirs is touched. Ticked again, they are back in the same party.
2. **Wish.** Open a shop and press **Wish** on a row. The thing stands on the **Market** tab under *Wishes*, with your face. − and + change how many, × removes it. **Wish for gold** is a wish like any other: so much out of the party gold for you alone.
3. **Put something in To sell.** Right-click a thing on your sheet or in the Stash, also inside a shared bag → *Put in To sell*, or drag it onto the **To sell** tab. It stays on its carrier until a buy needs it. The order matters: the top one is sold first. *Keep* takes it out again. A thing may be shared and in To sell at once.
4. **Put some in.** Your own gold is yours. The button puts as much of it as you like into the party gold (a Party Purse).
5. **Sort together.** Drag a wish up into **This buy** (or press *Add*), and drag rows into the order you want. A line shows how far the money reaches. Under each row stands who moved it last.
6. **Buy all of this.** It asks "Are you sure all party members agree?" and lists what is bought for whom, what is sold and the gold afterwards. Then everything is on the right sheets at once, also of those who are offline.
7. **Undo** takes the newest buy back, whole or not at all. The wishes stand in *This buy* again.

**The money line:** *Buying power* = party gold + everything in To sell at its listed price. *This buy* = what stands there now. *Left*, or *Short by*. Own gold is in none of it; each player reads only their own.

**How it pays:** gold first, the fullest purse first, then To sell from the top, only as many pieces as are needed. Change goes into the fullest purse. With no purse at all, a new one appears.

**Gear value** shows what everybody carries, the most as 100 %, with *Next big item* on the lowest. It is a picture to talk about, not a rule. What a hero wears always counts; other things only while they are neither shared nor in To sell; gold never. Magic without a price counts by its rarity (uncommon 400, rare 4,000, very rare 40,000). Beside each name: how much of this buy goes to them.

## For the GM

- **First thing after the install: open the Party tab.** The ticks are filled once, from the world's primary party sheet (dnd5e). After that they are only changed by hand. Two groups in one world are two lists; they never see or pay for each other. A hero ticked into another party leaves the old one, and party gold they carry goes to the fullest other purse.
- **Whose market you see:** that of the hero whose token you select, else the one you looked at last (also when you just unticked its last hero), else the first with somebody logged in. Opened from a sheet, the window is that hero's.
- **What the party could raise** stands above the lists, for you only: buying power, own coins, and what is shared and not for sale.
- **Shop prices…** beside it sets one % for the ticked shops on the map you are looking at (Item Piles' own price level). Untick a shop you priced by hand. The box is empty when the shops differ.
- **A sold-out bag stays in the shop, marked *not for sale*:** dnd5e cannot count a container down to 0. Undo takes the mark off; to restock by hand, take it off in Item Piles' item settings.
- **Trade-in cut:** Configure Settings → Pentaryn Stash. 0 is the full listed price. It takes its % off the sum of what is sold, never off a price on an item.
- **Helpers in the party** (same place): names or first names, with commas between them. A helper carries, wishes and sells like anybody, but has no bar and is never *Next big item*.
- **Your own shop window is unchanged.** Buy and Sell are still there for you: that is how you do a private deal. A service, a thing with no price, one that wants something else than coins: the player reads "Ask the GM for this one." or "No price yet."
- **You need not be logged in.** The always-on GM login "Claude" does all the work whenever it is connected, also while your own page is open or your laptop sleeps. Only while Claude is away does your page do it. Setting *Always-on GM login* names it.
- With no GM at all connected nothing can be written; the window still reads.
- **Take out of a Party Purse is yours alone.** Players get gold out by wishing for it. In your own window without a hero, *Put in* and *Take out* are grey: open the stash from a hero's sheet, or change the coins on the sheet.
- **Undo lives in the chat.** The whispered receipt is what Undo reads, and what a buy that was cut off is finished from. Before you clear the chat log, open the stash window once; clearing it ends the Undo.
- **Tell the players once:** as soon as the stash has written the coins of a D&D Beyond character, their coins live in Foundry. A sync no longer changes them, so gold is changed on the Foundry sheet. (pentaryn-importer 1.6.0 does this.)

## When something looks wrong

| What you see | Why, and what to do |
|---|---|
| The Market shows nobody, or "Tick yourself on the Party tab first." | That hero has no tick. Alt+S → Party. |
| "This hero has met two parties. …" | Only for a hero who was never in a party: nobody can tell which one is meant. Somebody already in the right party sets the tick, or you do with a hero of that party selected. |
| Somebody is not on the Party tab at all | Not pinned to a player ([`pins.md`](pins.md)), or the hero looking has never met them and they were never unticked from this party. You see everybody. |
| "Pinning is switched off …" | Configure Settings → Pentaryn Pins. Without it there is no party. |
| A shop still has Buy and Sell for a player | `pentaryn-stash` is not active, or dropbin is older than 0.7.0. For you they are always there. |
| **Buy all of this** is grey | The words beside it say why: short of money, nothing of it in a shop now, no GM. |
| "Not in the shop now." on a wish | Sold out, hidden or not for sale in Item Piles, or the shop is gone. The wish waits and finds the goods again after a restock, by name. Take it off for now. |
| "The rows above take all the shop has." | Other wishes in *This buy* have the last ones. Change the order, or take one off. |
| "Something changed. Nothing was bought or sold. Look again." | Somebody changed a list, a price or a purse while the question was open. Press again. |
| "It takes a moment longer. …" | The GM's page is slow or was cut off. Wait; **do not** correct by hand. The buy is finished by itself: at the next buy, at the GM page's next start, or when anybody opens the window. |
| Numbers look old after such a cut-off buy | F5 on that player's page. Foundry does not tell other pages about a write that was cut in the middle. |
| "This buy cannot be taken back any more." and the like | Something of it is used up, sold on or spent, or its hero has no tick now. The sentence names it. Correct by hand. |
| No Undo line | Only the newest buy has one, and only while its chat line exists. |
| A hero's gold on D&D Beyond is not what the sheet says | On purpose, see *Tell the players once*. |

`game.pentaryn.stash.selftest()` in the GM's console: every line should be `ok`.

## API quick calls

```js
const stash = game.pentaryn.stash;
stash.view({ actor: "Marwen" }).people;                 // the Party tab: who is ticked, by whom
stash.market({ actor: "Marwen" });                      // everything both tabs show; power, pay, left in copper
stash.canWish({ item: "<uuid of a shop's item>", actor: "Marwen" });   // why a Wish button is grey
await stash.party.set({ who: "Marwen", on: true, dryRun: true });      // a tick
await stash.settle();                                    // finish a cut-off buy now
```

All sums in the API are in copper. The whole contract: `stash.describe()`.

## Known gaps

- Two rows of the same goods in one shop count as one row; after a buy the other is found.
- *Put some in* needs the exact coins: somebody with only platinum changes it on the sheet first ("There are not enough coins.").
- Undo is all or nothing: one potion drunk, and the rest is corrected by hand.
- A wish for gold does not move the Gear value bars.
- A thing deleted by hand in the very moment a buy is being written can come back as if it had been missing.
- All browser cases (`automation/browser-test/market`) have passed, but not yet all in one run on the last code, and none with a real D&D Beyond sync (F6 uses a made-up one).
