# Mail and Customer Menu — Design Specification

Source: Joinf / Futong Trade (`trade.joinf.com`), English UI. Captured 21 Dec 2026 from the live page at a 1464 × 847 CSS px viewport.

Sizes and colors are computed styles or stylesheet rules unless marked *(visual)*, which means estimated from a screenshot. All sample data below is placeholder.

---

## 1. Color schema

### 1.1 Brand and action

| Token | Hex | Use |
|---|---|---|
| `--primary` | `#1366FF` | Buttons, links, active menu, unread counts, active page, tab underline |
| `--primary-hover` | `#4285FF` | Primary button hover |
| `--primary-active` | `#115CE6` | Primary button pressed |
| `--primary-disabled` | `#89B3FF` | Primary button disabled |
| `--primary-bg` | `#E9F1FF` | Selected folder, submenu or tree node |
| `--primary-bg-menu` | `#E7F0FF` | Base menu hover rule (overridden in the side menu) |

### 1.2 Top navigation

| Token | Hex | Use |
|---|---|---|
| `--header-bg` | `#2A394C` | Top bar |
| `--header-active` | `#233143` | Selected top tab |
| `--header-text` | `#FFFFFF` | Tab labels |
| `--header-text-muted` | `#FFFFFF` at 70% | Utility links (search, help, information) |

### 1.3 Text

| Token | Hex | Use |
|---|---|---|
| `--text` | `#252627` | Body, menu items, table cells |
| `--text-regular` | `#606266` | Pagination, default buttons, checkboxes |
| `--text-secondary` | `#72767C` | Toolbar icons, mail preview, menu arrows |
| `--text-muted` | `#9D9DA1` | Preview snippet tail |
| `--text-placeholder` | `#969799` | Input icons, sort carets |
| `--text-empty` | `#909399` | "No data" message |
| `--text-disabled` | `#C8C9CC` | Disabled select |

### 1.4 Surfaces and lines

| Token | Hex | Use |
|---|---|---|
| `--bg` | `#FFFFFF` | Content, rows |
| `--bg-side` | `#F7F8FA` | Primary side menu, disabled input |
| `--bg-subtle` | `#F6F8FA` | Date group row, inactive card tab |
| `--bg-field` | `#F2F3F5` | Inputs, selects, table header, filter button |
| `--bg-row-hover` | `#E9EBEE` | Table row hover |
| `--divider` | `#EDEDF1` | Row and panel dividers |
| `--border-header` | `#D9DEE5` | Table header bottom line, toolbar separator |
| `--border` | `#D9D9D9` | Pagination and default button border |
| `--border-tabs` | `#E4E7ED` | Card tabs bottom line |
| `--border-checkbox` | `#A8A9AB` | Checkbox outline |

### 1.5 Status

| Token | Hex | Use |
|---|---|---|
| `--warning` | `#FAAD14` | Unread dot, favourite star *(visual for star)* |
| `--star-off` | about `#D0D0D4` *(visual)* | Unstarred icon |

### 1.6 CSS variables

```css
:root {
  --primary: #1366ff;
  --primary-hover: #4285ff;
  --primary-active: #115ce6;
  --primary-disabled: #89b3ff;
  --primary-bg: #e9f1ff;

  --header-bg: #2a394c;
  --header-active: #233143;

  --text: #252627;
  --text-regular: #606266;
  --text-secondary: #72767c;
  --text-muted: #9d9da1;
  --text-placeholder: #969799;
  --text-disabled: #c8c9cc;

  --bg: #ffffff;
  --bg-side: #f7f8fa;
  --bg-subtle: #f6f8fa;
  --bg-field: #f2f3f5;
  --bg-row-hover: #e9ebee;

  --divider: #ededf1;
  --border-header: #d9dee5;
  --border: #d9d9d9;
  --warning: #faad14;

  --radius-sm: 3px;
  --radius: 4px;
  --radius-pill: 10px;

  --font: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif;
}
```

---

## 2. Typography

Base family: `var(--font)`.

| Element | Size | Weight | Color |
|---|---|---|---|
| Top tab | 13px | 400 (selected 700) | white |
| "AI Agent" tab | 15px | 600 | white |
| Side menu item | 14px | 400 (active 600) | `--text` / `--primary` |
| Page tab (client, Public Pool) | 16px *(underline element)* | 600 | `--primary` |
| Mail folder | 14px | 400 (selected 600, 12px label container) | `--text` / `--primary` |
| Folder unread count | 12px | 600 | `--primary` |
| Table header and cell | 14px | 400 | `--text` |
| Sender, subject, customer name | 14px | 700 | `--text` (mail subject `--primary`) |
| Group row ("Today") | 12px | 400 | `--text` |
| Primary button | 14px | 500 | white |
| Pagination | 13px | 400–500 | `--text-regular` |

---

## 3. Spacing, radius, elevation

- **Control height:** 32px (buttons, inputs, pagination). Icon buttons 28–32px.
- **Menu and tree row:** 40px.
- **Table header:** 40px. **Row:** 41px (40 + 1px divider). **Group row:** 36px.
- **Radius:** 4px for buttons, inputs and selected items; 3px for pagination; 10px for count badges; 50% for round icon buttons and dots; 2px for checkbox and dialog.
- **Cell padding:** left 5px (mail), 10px (customer).
- **Shadow:** flat UI. One soft left shadow, `-4px 0 10px rgba(0,26,74,.1)`. Dialogs use `0 1px 3px rgba(0,0,0,.3)`.

---

## 4. Global shell

```
┌──────────────────────────── Top bar 45px ────────────────────────────┐
├──────────┬───────────────────────────────────────────────────────────┤
│ Side     │  Module area                                              │
│ menu     │  (Mail or Customer)                                       │
│ ~140px   │                                                           │
│ [≡] 40px │                                                           │
└──────────┴───────────────────────────────────────────────────────────┘
```

### 4.1 Primary side menu

- Background `--bg-side`; items 124 × 40px, 8px side inset, radius 4px, padding `0 8px`.
- Icon 16 × 16px, `--text-secondary`, followed by the label. Long labels truncate with `…`.
- Items: InCommon, Workbench, Approval, **Mail** (starred), Link Up, **Customer**, Coordination, Marketing, Bank Account, Supplier, Cloud, Message.
- **Active:** text and icon `--primary`, weight 600, filled icon, no background.
- **Hover:** transparent background, text `--primary`.
- Parent items show a 10px arrow (right when closed, down when open).
- Collapse bar: 40px, pinned to the bottom.

---

## 5. Mail module

### 5.1 Layout

| Column | x | Width |
|---|---|---|
| Side menu | 0 | ~140px |
| Folder panel | 141 | 169px |
| Message list | 311 | 1153px (fluid) |

```
┌─ Folder panel ──┬─ Toolbar: [account ▾][search][filter]     refresh ⋮ More ⚙ ┐
│ [Write an email]├─ Header:  From ⇅        Subject ⇅        date ⇅    ⚙ ▾      │
│ [salesperson ▾] ├─ ▾ Today(n)                                                 │
│ [✉ | 👤 ▾]      │  ☐ ● 👤 Sender  ☆ 【Inbox】Subject - preview   MM/DD HH:mm  │
│  folders        ├─ ▾ Yesterday(n) …                                           │
│  search folder  ├─────────────────────────────────────────────────────────────┤
│  custom box     │  n items in total        ‹ 1 2 3 4 5 6 … N ›  20/page  Go to │
└─────────────────┴─────────────────────────────────────────────────────────────┘
```

### 5.2 Folder panel

**Compose button:** 121 × 32px, `--primary`, white 14px/500, radius 4px, label "Write an email".

**Salesperson select:** 145 × 32px, `--bg-field`, no visible border.

**Card tabs (mail / contacts):** two 85 × 34px tabs. Active: white background, `--primary` icon. Inactive: `--bg-subtle`.

**Folder list** (rows 149 × 40px):

| Group | Items |
|---|---|
| Main | Unread email, Inbox (count), Star mail, Draft box (count), Out box, Sent (count) |
| See more (collapsible) | Bulk outbox, Approval Box, Trash bin (count), Recycling bin (count), Email tracking |
| Other | Search folder (collapsible), name search field, Custom Box (collapsible) |

- Text indent 29px, right padding 12px.
- **Selected:** `--primary-bg`, text `--primary`, weight 600, radius 4px.
- Counts are right-aligned, `--primary`, 12px/600.
- Groups are separated by a 1px divider.

### 5.3 Toolbar

- Account select (`--bg-field`, 32px), search input "Topic, text and attachment", 32px square filter button.
- Right side: refresh and More, `--text-secondary`, 14px.

### 5.4 Message table

| Column | Width | Content |
|---|---|---|
| Checkbox | 35px | 14px box, shown on row hover |
| Status | 26px | Unread dot `--warning`, about 10px |
| From | 300px | Contact icon + name and address, 700, ellipsis; left padding 24px |
| Star | 30px | Toggle |
| Subject | 500px | `【Inbox】` + subject (`--primary`, 700) + ` - ` + preview (`--text-muted`) |
| Date | 130px | `MM/DD HH:mm` |
| Actions | 140px | On hover: bookmark, copy, delete, more |

- Header: `--bg-field`, bottom line `--border-header`, sortable columns with stacked carets.
- Group row: `--bg-subtle`, arrow + label + count, select-all checkbox on the first.
- Row: white, bottom line `--divider`. **Hover:** `--bg-row-hover`.

---

## 6. Customer module

### 6.1 Menu structure

Customer (expandable)
- **Customer** (starred) → page tab "client"
- **Public Pool** (starred) → page tab "Public Pool"
- **Recycle Box** → page tab "Recycling bin"

Submenu rows: 124 × 40px, left indent 28px. **Selected:** `--primary-bg`, text `--primary`.

### 6.2 Page tabs

- Opened pages stack as tabs above the content.
- Active: `--primary` text, 600, with a 2px `--primary` underline (about 189px wide).
- Closable tabs show `×`; a `⋮` button follows the last tab.

### 6.3 Layout

| Column | x | Width |
|---|---|---|
| Side menu | 0 | ~140px |
| Tree panel (resizable, collapsible) | 141 | 200px |
| List | 341 | 1123px (fluid) |

The tree panel has a right line `--divider` and a 5px resize handle. Its top area is 57px high and holds the salesperson select (155 × 32px).

### 6.4 Tree panel

- "Star customer": 14px/600, row 40px.
- "All customers": root node. **Selected:** `--primary-bg`, `--primary`, 600, radius 4px, padding 10px.
- Child nodes (departments): 40px rows, indented, with arrows.
- "Search folder": 14px/600 with a `+` button on the right.
- Sections are separated by 1px `--divider`.
- Recycle Box has no tree panel.

### 6.5 Toolbar (56px high, 20px side padding)

| Page | Left | Right |
|---|---|---|
| Customer | Code/name search (168px), Follow-up (132px), Create date, Creation source, filter | Export icon, refresh, ⋮, divider, **AI建档** (84 × 32px primary), **Quickly…** split button (117 × 32px) |
| Public Pool | Code search, Customer Tag, Country/Region, Country group, filter | Export, import, refresh, ⋮ |
| Recycle Box | Salesman, Follow-up, Main products, filter | Export, refresh, clear, ⋮ |

### 6.6 Customer table

The table scrolls horizontally (header about 4,258px wide including frozen columns).

- **Customer columns:** Code, Name, Short Name, isAsterisk, Type, Source, Grade (120px each), Country/Region (160), Main product (150), Business type (120), Website (210), Address, Telephone (120), Activity type (200), Contact nickname, Contact name (120), Contact email (200), Mobile, Fax, Bank account, Bank, Department, Salesman (120), To-public-pool time, Last transfer, Recent follow-up (160), Create time (120), Description (210), Actions (140).
- **Public Pool:** Code, Name, Short Name, Label, Type, Source, Grade, Country/Region…
- **Recycle Box:** Customer Code, Customer…, Customer Name, Country/Region, Main products, Customer…, Source of…, Follow-up…, Operator.
- Name and short name are 700; other cells are 400.
- Country cells show a flag icon before the name.
- Type and Grade cells have a small trailing lookup icon.

---

## 7. Shared components

### Buttons

| Type | Background | Border | Text |
|---|---|---|---|
| Primary | `#1366FF` | `#1366FF` | white |
| Primary hover | `#4285FF` | `#4285FF` | white |
| Primary pressed | `#115CE6` | `#115CE6` | white |
| Primary disabled | `#89B3FF` | `#89B3FF` | white |
| Default | `#FFFFFF` | `#D9D9D9` | `#606266` |
| Default hover | `#E8F3FF` | `#B9DAFE` | `#1783FB` |

### Inputs and selects
32px high, `--bg-field`, transparent border, radius 4px, padding `0 10px` (35px right with suffix icon). Focus border `--primary`.

### Pagination (60px bar, padding `14px 20px 0 12px`)
Total on the left; 32 × 32px page buttons with 1px `--border` and radius 3px; active page `--primary` with white text; `20/page` selector; "Go to" field (60px).

### Count badge
36 × 20px, radius 10px, padding `0 6px`, `--primary` 12px/600, transparent background.

### Empty state
Centered grey tray icon with "No data yet", 14px, `#909399`.

### Dropdown menu
White, border `#EBEEF5`, radius 4px, padding `5px 0`; item hover `#E8F3FF`.

---

## 8. Inconsistencies to fix in a rebuild

1. **Mail folder font.** It is set to `MicrosoftYaHei` with no fallback, so it renders as a serif font on this machine, unlike the rest of the UI. Use `var(--font)`.
2. **Two blues for hover.** Default buttons and dropdowns still use an older blue (`#1783FB` / `#E8F3FF`) while the brand is `#1366FF`.
3. **Mixed languages.** "AI建档", type and source values stay in Chinese in the English UI.
4. **Truncation.** Side menu labels ("Workbe…", "Coordina…") and filter placeholders are cut off; widen them or add tooltips.
5. **Overlap.** "advanced" collides with "AI Asst." in the top bar, and submenu stars overlap labels.
6. **Spelling.** "Crear fuente" appears in the creation-source filter.

---

## 9. Not covered

Mail reading view, compose window, customer detail page, create/edit forms, filter drawers and dropdown contents were not opened. The stack appears to be Vue with Element UI (`el-` class names).
