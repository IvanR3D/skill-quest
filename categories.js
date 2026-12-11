// ===== CATEGORIES =====
// Data model and helpers for user-defined skill tree categories.
//
// Category: { id, name, color, icon }
//   - id is a stable identifier; relationships never use the name
//   - display order is the category's position in app.categories
// Skill tree: tree.categoryIds holds zero or more category ids.
//   Completion data stays on the tree itself, so a tree that belongs to
//   several categories is still one tree with one set of progress.
//
// This file has no DOM access so it can be unit tested with Node
// (see tests/categories.test.js). It is loaded before main.js.

const CATEGORY_NAME_MAX_LENGTH = 40;
const DEFAULT_CATEGORY_COLOR = "#6B7280";
const DEFAULT_CATEGORY_ICON = "🏷️";

// Icons offered in the category editor (emoji, like the rest of the UI)
const CATEGORY_ICONS = [
  "🏷️", "💻", "🎨", "🗣️", "🎵", "💪", "📦", "⚙️", "🔧", "🔌", "🤖", "🔨",
  "🖨️", "🧪", "📐", "🧵", "🍳", "🌱", "📚", "💼", "🏠", "🚀", "🎮", "⭐",
];

// The categories that existed before categories became editable. Their ids
// match the old tree.category values so existing data maps onto them.
const DEFAULT_CATEGORIES = [
  { id: "programming", name: "Programming", color: "#3B82F6", icon: "💻" },
  { id: "design", name: "Design", color: "#8B5CF6", icon: "🎨" },
  { id: "language", name: "Language", color: "#10B981", icon: "🗣️" },
  { id: "music", name: "Music", color: "#EC4899", icon: "🎵" },
  { id: "fitness", name: "Fitness", color: "#F59E0B", icon: "💪" },
  { id: "other", name: "Other", color: "#6B7280", icon: "📦" },
];

// ----- Validation -----
function normalizeCategoryName(name) {
  if (typeof name !== "string") return "";
  return name
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CATEGORY_NAME_MAX_LENGTH)
    .trim();
}

function isValidCategoryColor(color) {
  return typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
}

function isValidCategoryIcon(icon) {
  return CATEGORY_ICONS.includes(icon);
}

// Returns { name } when the name is usable, otherwise { error }
function validateCategoryName(categories, name, excludeId) {
  const cleanName = normalizeCategoryName(name);
  if (!cleanName) return { error: "Category name cannot be empty." };
  if (findCategoryByName(categories, cleanName, excludeId)) {
    return { error: `A category named "${cleanName}" already exists.` };
  }
  return { name: cleanName };
}

// ----- Queries -----
function getCategoryById(categories, id) {
  return categories.find((category) => category.id === id);
}

// Case-insensitive name lookup, optionally ignoring one category
function findCategoryByName(categories, name, excludeId) {
  const key = normalizeCategoryName(name).toLowerCase();
  return categories.find(
    (category) =>
      category.id !== excludeId && category.name.toLowerCase() === key
  );
}

// Categories of a tree, in category display order
function getCategoriesForTree(tree, categories) {
  const ids = (tree && tree.categoryIds) || [];
  return categories.filter((category) => ids.includes(category.id));
}

function getTreesInCategory(trees, categoryId) {
  return getTreesInAnyCategory(trees, [categoryId]);
}

// Each tree appears at most once, however many of the categories it is in
function getTreesInAnyCategory(trees, categoryIds) {
  return trees.filter((tree) =>
    (tree.categoryIds || []).some((id) => categoryIds.includes(id))
  );
}

function getUncategorizedTrees(trees) {
  return trees.filter(
    (tree) => !tree.categoryIds || tree.categoryIds.length === 0
  );
}

// ----- Changes -----
function createCategoryId() {
  const random = Math.random().toString(36).slice(2, 8);
  return `cat-${Date.now().toString(36)}-${random}`;
}

// Adds a category to the list. Returns { category } or { error }
function createCategory(categories, { name, color, icon } = {}) {
  const result = validateCategoryName(categories, name);
  if (result.error) return result;

  const category = {
    id: createCategoryId(),
    name: result.name,
    color: isValidCategoryColor(color) ? color : DEFAULT_CATEGORY_COLOR,
    icon: isValidCategoryIcon(icon) ? icon : DEFAULT_CATEGORY_ICON,
  };
  categories.push(category);
  return { category };
}

// Changes name, color and/or icon. Nothing changes unless all are valid.
function updateCategory(categories, id, changes) {
  const category = getCategoryById(categories, id);
  if (!category) return { error: "Category not found." };

  let name = category.name;
  if (changes.name !== undefined) {
    const result = validateCategoryName(categories, changes.name, id);
    if (result.error) return result;
    name = result.name;
  }
  if (changes.color !== undefined && !isValidCategoryColor(changes.color)) {
    return { error: "Please choose a valid color." };
  }
  if (changes.icon !== undefined && !isValidCategoryIcon(changes.icon)) {
    return { error: "Please choose a valid icon." };
  }

  category.name = name;
  if (changes.color !== undefined) category.color = changes.color;
  if (changes.icon !== undefined) category.icon = changes.icon;
  return { category };
}

// Deletes a category and its tree associations. Trees and progress are kept.
function removeCategory(categories, trees, id) {
  const index = categories.findIndex((category) => category.id === id);
  if (index === -1) return false;

  categories.splice(index, 1);
  trees.forEach((tree) => {
    if (Array.isArray(tree.categoryIds)) {
      tree.categoryIds = tree.categoryIds.filter((categoryId) => categoryId !== id);
    }
  });
  return true;
}

// Moves a category by offset positions (-1 = up, 1 = down)
function moveCategory(categories, id, offset) {
  const from = categories.findIndex((category) => category.id === id);
  const to = from + offset;
  if (from === -1 || to < 0 || to >= categories.length) return false;

  const [category] = categories.splice(from, 1);
  categories.splice(to, 0, category);
  return true;
}

function setTreeCategory(tree, categoryId, assigned) {
  const ids = (tree.categoryIds || []).filter((id) => id !== categoryId);
  if (assigned) ids.push(categoryId);
  tree.categoryIds = ids;
}

// ----- Migration, import and repair -----
// A readable id for a stored category that has none. Deterministic, so
// loading the same data twice gives the same id.
function makeCategoryIdFromName(categories, name) {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const base = `cat-${slug || "category"}`;
  let id = base;
  for (let n = 2; getCategoryById(categories, id); n++) id = `${base}-${n}`;
  return id;
}

// Adds the valid entries of `incoming` to `categories` (in place). An entry
// whose id or name already exists is merged into that category instead of
// being duplicated. With updateExisting, an entry with the same id also
// replaces that category's name (unless taken), color and icon.
// Entries with a known id are resolved first, so a rename in the file is
// applied before other entries are matched by name and the order of the
// entries cannot change the result.
// Returns a Map of incoming id -> id in `categories`.
function mergeCategories(categories, incoming, { updateExisting = false } = {}) {
  const idMap = new Map();
  if (!Array.isArray(incoming)) return idMap;

  const entries = incoming
    .filter((raw) => raw && typeof raw === "object")
    .map((raw) => ({
      raw,
      name: normalizeCategoryName(raw.name),
      id: typeof raw.id === "string" && raw.id !== "" ? raw.id : null,
    }))
    .filter((entry) => entry.name);

  // Pass 1: entries whose id is already in the list
  const known = new Set(categories.map((category) => category.id));
  const remaining = [];
  entries.forEach((entry) => {
    if (!entry.id || !known.has(entry.id)) {
      remaining.push(entry);
      return;
    }
    const sameId = getCategoryById(categories, entry.id);
    if (idMap.has(entry.id)) return; // duplicate id in the file: first wins
    idMap.set(entry.id, sameId.id);
    if (updateExisting) {
      const { raw, name } = entry;
      if (!findCategoryByName(categories, name, sameId.id)) sameId.name = name;
      if (isValidCategoryColor(raw.color)) sameId.color = raw.color;
      if (isValidCategoryIcon(raw.icon)) sameId.icon = raw.icon;
    }
  });

  // Pass 2: everything else is matched by name or added
  remaining.forEach(({ raw, name, id: rawId }) => {
    const hasId = rawId !== null;
    const existing =
      (hasId && getCategoryById(categories, rawId)) ||
      findCategoryByName(categories, name);
    if (existing) {
      if (hasId && !idMap.has(rawId)) idMap.set(rawId, existing.id);
      return;
    }

    const id = hasId ? rawId : makeCategoryIdFromName(categories, name);
    categories.push({
      id,
      name,
      color: isValidCategoryColor(raw.color) ? raw.color : DEFAULT_CATEGORY_COLOR,
      icon: isValidCategoryIcon(raw.icon) ? raw.icon : DEFAULT_CATEGORY_ICON,
    });
    if (hasId) idMap.set(raw.id, id);
  });
  return idMap;
}

// Merges the categories of an imported file into `categories` (in place):
//  - same id: the file's name, color and icon are applied
//  - same name, different id: merged into the existing category
//  - otherwise: added after the existing categories
// On a fresh start (no trees, untouched default categories) the file's
// categories are taken as they are, so restoring a backup also restores
// their order and any deleted defaults stay deleted.
// Returns a Map of file id -> id in `categories`, for normalizeTreeCategories.
function importCategories(categories, trees, incoming) {
  if (!Array.isArray(incoming)) return new Map();

  const isFreshStart =
    trees.length === 0 &&
    JSON.stringify(categories) === JSON.stringify(DEFAULT_CATEGORIES);
  if (isFreshStart) categories.length = 0;

  return mergeCategories(categories, incoming, { updateExisting: true });
}

// Finds or creates the category for an old single tree.category value
function ensureLegacyCategory(categories, legacyId) {
  if (getCategoryById(categories, legacyId)) return legacyId;

  const preset = DEFAULT_CATEGORIES.find((category) => category.id === legacyId);
  const name = preset
    ? preset.name
    : normalizeCategoryName(legacyId.charAt(0).toUpperCase() + legacyId.slice(1));
  if (!name) return null;

  const sameName = findCategoryByName(categories, name);
  if (sameName) return sameName.id;

  categories.push({
    id: legacyId,
    name,
    color: preset ? preset.color : DEFAULT_CATEGORY_COLOR,
    icon: preset ? preset.icon : DEFAULT_CATEGORY_ICON,
  });
  return legacyId;
}

// Gives a tree a clean categoryIds array: converts the old single
// tree.category value, applies idMap, and drops duplicates and ids of
// categories that do not exist.
function normalizeTreeCategories(tree, categories, idMap = new Map()) {
  if (!tree || typeof tree !== "object") return;

  let ids = [];
  if (Array.isArray(tree.categoryIds)) {
    ids = tree.categoryIds.map((id) => (idMap.has(id) ? idMap.get(id) : id));
  } else if (typeof tree.category === "string") {
    ids = [ensureLegacyCategory(categories, tree.category)];
  }

  tree.categoryIds = ids.filter(
    (id, index) =>
      typeof id === "string" &&
      getCategoryById(categories, id) &&
      ids.indexOf(id) === index
  );
  delete tree.category;
}

// Returns a valid category list for stored data and repairs the trees in
// place. Data saved before categories existed (categories missing) gets the
// default categories. Running it again on its own output changes nothing.
function normalizeCategoryState(categories, trees) {
  let list;
  let idMap = new Map();
  if (Array.isArray(categories)) {
    list = [];
    idMap = mergeCategories(list, categories);
  } else {
    list = DEFAULT_CATEGORIES.map((category) => ({ ...category }));
  }

  if (Array.isArray(trees)) {
    trees.forEach((tree) => normalizeTreeCategories(tree, list, idMap));
  }
  return list;
}

// ----- Display helpers -----
function getRelativeLuminance(hexColor) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hexColor.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : Math.pow((channel + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// White or black text, whichever contrasts more with the background color.
// One of the two always reaches at least 4.5:1 (WCAG AA), whatever the color.
function getReadableTextColor(backgroundColor) {
  const color = isValidCategoryColor(backgroundColor)
    ? backgroundColor
    : DEFAULT_CATEGORY_COLOR;
  const luminance = getRelativeLuminance(color);
  const contrastWithWhite = 1.05 / (luminance + 0.05);
  const contrastWithBlack = (luminance + 0.05) / 0.05;
  return contrastWithWhite >= contrastWithBlack ? "#FFFFFF" : "#000000";
}

function escapeHTML(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (char) => entities[char]);
}

// Allow the helpers to be required by the Node unit tests
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    CATEGORY_NAME_MAX_LENGTH,
    CATEGORY_ICONS,
    DEFAULT_CATEGORIES,
    DEFAULT_CATEGORY_COLOR,
    DEFAULT_CATEGORY_ICON,
    normalizeCategoryName,
    isValidCategoryColor,
    isValidCategoryIcon,
    validateCategoryName,
    getCategoryById,
    findCategoryByName,
    getCategoriesForTree,
    getTreesInCategory,
    getTreesInAnyCategory,
    getUncategorizedTrees,
    createCategory,
    updateCategory,
    removeCategory,
    moveCategory,
    setTreeCategory,
    mergeCategories,
    importCategories,
    normalizeTreeCategories,
    normalizeCategoryState,
    getReadableTextColor,
    escapeHTML,
  };
}
