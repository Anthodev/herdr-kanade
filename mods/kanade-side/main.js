// kanade-side: the left column. Its head, "Go to", the spaces with their tabs and sub-agents, its foot. Lot 3.
//
// Blocks    `side-top` { part: "top" }, 44 px, moves the window; `side-body` { part: "body" }
//           Narrower than 120 px it is a rail: icons and marks. kanade-core folds it (kanade-core.fold), nobody else
//           resizes it. On a Mac the system's buttons stand over side-top: 84 px of rail
// Commands  focus
// Writes    kanade.spaceIcons { [space id]: a name of SPACE_ICONS }, one for each space from the first time it is seen;
//           kanade.side.hiddenQuotas (foot.js: a provider hidden from its row's menu in the foot)
// Reads     spaces(), panes(), agents(), terminals(), machines(); kanade.kids (kids.js), kanade.stateHistory (history.js),
//           kanade.quick (its format is at the top of world.js), kanade.update { state, latest }; kanade.quota, kanade.machine
//           (the foot), kanade.side.hiddenQuotas (which of its rows are hidden, chosen in the settings or that menu); options tabs,
//           helpers, branch, hide_names, measures. The repository of the folders in sight, never
//           written (repo.js): beside names when `branch` says so, in tooltips, and below hovered or focused agents
// Files     model.js (what is there), tree.js (which rows, and why: what holds while the pointer is here), rows.js (how they
//           look), menus.js, column.js, top.js, agents.js. NOT lot 3's: foot.js and machine-card.js (lot 9)
// Contract  footRows(view): Item[], the rows of the foot; `view` is this mod's: floats, nav, open { [key]: boolean }.
//           openCard(view, cx, measure?): the card of the machine, hung from the row "machine" of the foot.
//           Folded, column.js draws those of the first level alone, with their tooltip, and a press unfolds the column
import { View, div } from "gpui-kit";
import { props } from "herdr";
import { Column } from "./column.js";
import { Top } from "./top.js";

export default class Side extends View {
  /** @param {any} _props @param {import("gpui-kit").AsyncContext} cx */
  init(_props, cx) { this.view = props()?.part === "top" ? new Top(cx) : new Column(cx); }
  /** @param {import("gpui-kit").Context} cx */
  render(cx) { return this.view?.render(cx) ?? div(); }
}
