// Unit tests for categories.js. Run with Node 18+: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../categories.js");

function makeTree(id, categoryIds, completed = 0) {
  return {
    id,
    name: `Tree ${id}`,
    categoryIds,
    skills: [0, 1, 2].map((i) => ({ id: `skill-${i}`, completed: i < completed })),
  };
}

function defaults() {
  return C.normalizeCategoryState(undefined, []);
}

test("first run seeds the default categories", () => {
  const categories = defaults();
  assert.deepEqual(
    categories.map((c) => c.id),
    ["programming", "design", "language", "music", "fitness", "other"]
  );
  // Seeded categories are copies, not the shared constant
  categories[0].name = "Changed";
  assert.equal(C.DEFAULT_CATEGORIES[0].name, "Programming");
});

test("create a category with a unique id, name, color and icon", () => {
  const categories = defaults();
  const { category } = C.createCategory(categories, {
    name: "  Electromechanical   Engineering ",
    color: "#112233",
    icon: "🤖",
  });
  assert.equal(category.name, "Electromechanical Engineering");
  assert.equal(category.color, "#112233");
  assert.equal(category.icon, "🤖");
  assert.match(category.id, /^cat-/);
  assert.equal(categories.at(-1), category);

  const second = C.createCategory(categories, { name: "Digital Fabrication" });
  assert.notEqual(second.category.id, category.id);
  assert.equal(second.category.color, C.DEFAULT_CATEGORY_COLOR);
  assert.equal(second.category.icon, C.DEFAULT_CATEGORY_ICON);
});

test("invalid colors and icons fall back to defaults on create", () => {
  const categories = [];
  const { category } = C.createCategory(categories, {
    name: "Shop",
    color: "red; background:url(x)",
    icon: "<img>",
  });
  assert.equal(category.color, C.DEFAULT_CATEGORY_COLOR);
  assert.equal(category.icon, C.DEFAULT_CATEGORY_ICON);
});

test("empty, whitespace-only and duplicate names are rejected", () => {
  const categories = defaults();
  const before = categories.length;
  assert.ok(C.createCategory(categories, { name: "" }).error);
  assert.ok(C.createCategory(categories, { name: "   \t " }).error);
  assert.ok(C.createCategory(categories, { name: 42 }).error);
  assert.ok(C.createCategory(categories, { name: " programming " }).error);
  assert.equal(categories.length, before);
});

test("long names are truncated", () => {
  const { category } = C.createCategory([], { name: "x".repeat(100) });
  assert.equal(category.name.length, C.CATEGORY_NAME_MAX_LENGTH);
});

test("rename, recolor and change icon without touching trees", () => {
  const categories = defaults();
  const tree = makeTree("t1", ["music"], 2);
  const snapshot = JSON.stringify(tree);

  assert.ok(C.updateCategory(categories, "music", { name: "Guitar & Bass" }).category);
  assert.ok(C.updateCategory(categories, "music", { color: "#000000", icon: "🎮" }).category);

  const music = C.getCategoryById(categories, "music");
  assert.equal(music.name, "Guitar & Bass");
  assert.equal(music.color, "#000000");
  assert.equal(music.icon, "🎮");
  assert.equal(JSON.stringify(tree), snapshot);
});

test("renaming to the same name with different case is allowed", () => {
  const categories = defaults();
  assert.ok(C.updateCategory(categories, "music", { name: "MUSIC" }).category);
  assert.equal(C.getCategoryById(categories, "music").name, "MUSIC");
});

test("invalid updates change nothing", () => {
  const categories = defaults();
  const before = JSON.stringify(categories);
  assert.ok(C.updateCategory(categories, "music", { name: "Design" }).error);
  assert.ok(C.updateCategory(categories, "music", { name: "  " }).error);
  assert.ok(C.updateCategory(categories, "music", { name: "Ok", color: "blue" }).error);
  assert.ok(C.updateCategory(categories, "music", { icon: "x" }).error);
  assert.ok(C.updateCategory(categories, "missing", { name: "Ok" }).error);
  assert.equal(JSON.stringify(categories), before);
});

test("reorder categories", () => {
  const categories = defaults();
  assert.equal(C.moveCategory(categories, "design", -1), true);
  assert.deepEqual(categories.slice(0, 2).map((c) => c.id), ["design", "programming"]);
  assert.equal(C.moveCategory(categories, "design", -1), false); // already first
  assert.equal(C.moveCategory(categories, "other", 1), false); // already last
  assert.equal(C.moveCategory(categories, "missing", 1), false);
  assert.equal(C.moveCategory(categories, "programming", 1), true);
  assert.deepEqual(categories.slice(0, 3).map((c) => c.id), ["design", "language", "programming"]);
});

test("delete an empty category", () => {
  const categories = defaults();
  const trees = [makeTree("t1", ["music"])];
  assert.equal(C.removeCategory(categories, trees, "fitness"), true);
  assert.equal(C.getCategoryById(categories, "fitness"), undefined);
  assert.deepEqual(trees[0].categoryIds, ["music"]);
  assert.equal(C.removeCategory(categories, trees, "fitness"), false);
});

test("delete a category that contains trees keeps the trees and progress", () => {
  const categories = defaults();
  const robotics = makeTree("t1", ["programming", "other"], 2);
  const guitar = makeTree("t2", ["programming"], 1);
  const trees = [robotics, guitar];

  C.removeCategory(categories, trees, "programming");

  assert.equal(trees.length, 2);
  assert.deepEqual(robotics.categoryIds, ["other"]); // other association kept
  assert.deepEqual(guitar.categoryIds, []); // now uncategorized
  assert.equal(robotics.skills.filter((s) => s.completed).length, 2);
  assert.equal(guitar.skills.filter((s) => s.completed).length, 1);
  assert.deepEqual(C.getUncategorizedTrees(trees), [guitar]);
});

test("assign and unassign categories without duplicates", () => {
  const tree = makeTree("t1", []);
  C.setTreeCategory(tree, "programming", true);
  assert.deepEqual(tree.categoryIds, ["programming"]);
  C.setTreeCategory(tree, "other", true);
  C.setTreeCategory(tree, "other", true);
  assert.deepEqual(tree.categoryIds, ["programming", "other"]);
  C.setTreeCategory(tree, "programming", false);
  assert.deepEqual(tree.categoryIds, ["other"]);
  C.setTreeCategory(tree, "other", false);
  assert.deepEqual(tree.categoryIds, []);

  const legacyShape = { id: "t2" }; // no categoryIds yet
  C.setTreeCategory(legacyShape, "music", true);
  assert.deepEqual(legacyShape.categoryIds, ["music"]);
});

test("category queries return the same tree objects, each tree once", () => {
  const categories = defaults();
  const robotics = makeTree("t1", ["other", "programming"], 2);
  const guitar = makeTree("t2", ["music"]);
  const loose = makeTree("t3", []);
  const trees = [robotics, guitar, loose];

  assert.deepEqual(C.getTreesInCategory(trees, "programming"), [robotics]);
  assert.deepEqual(C.getTreesInCategory(trees, "other"), [robotics]);
  assert.deepEqual(C.getUncategorizedTrees(trees), [loose]);
  assert.deepEqual(
    C.getTreesInAnyCategory(trees, ["programming", "other", "music"]),
    [robotics, guitar]
  );
  // Same object in every view, so progress is shared
  assert.equal(C.getTreesInCategory(trees, "programming")[0], C.getTreesInCategory(trees, "other")[0]);
  // Categories come back in display order, not assignment order
  assert.deepEqual(
    C.getCategoriesForTree(robotics, categories).map((c) => c.id),
    ["programming", "other"]
  );
});

test("legacy stored data is migrated to the default categories", () => {
  const trees = [
    { id: "a", category: "programming", skills: [{ completed: true }] },
    { id: "b", category: "music", skills: [] },
    { id: "c", skills: [] },
  ];
  const categories = C.normalizeCategoryState(undefined, trees);

  assert.equal(categories.length, 6);
  assert.deepEqual(trees.map((t) => t.categoryIds), [["programming"], ["music"], []]);
  assert.ok(trees.every((t) => !("category" in t)));
  assert.equal(trees[0].skills[0].completed, true);
});

test("unknown legacy category values become categories", () => {
  const trees = [
    { id: "a", category: "custom" },
    { id: "b", category: "custom" },
    { id: "c", category: "   " },
  ];
  const categories = C.normalizeCategoryState(undefined, trees);
  const custom = C.getCategoryById(categories, "custom");
  assert.equal(custom.name, "Custom");
  assert.equal(categories.length, 7);
  assert.deepEqual(trees.map((t) => t.categoryIds), [["custom"], ["custom"], []]);
});

test("migration is idempotent", () => {
  const stored = {
    skillTrees: [
      { id: "a", category: "programming" },
      { id: "b", category: "custom" },
    ],
  };
  const first = C.normalizeCategoryState(stored.categories, stored.skillTrees);
  const afterFirst = JSON.stringify({ first, trees: stored.skillTrees });

  // Simulate save + reload twice
  for (let i = 0; i < 2; i++) {
    const reloaded = JSON.parse(afterFirst);
    const again = C.normalizeCategoryState(reloaded.first, reloaded.trees);
    assert.equal(JSON.stringify({ first: again, trees: reloaded.trees }), afterFirst);
  }
});

test("user changes survive repeated initialization", () => {
  const categories = defaults();
  const trees = [makeTree("t1", ["music"])];
  C.removeCategory(categories, trees, "design");
  C.updateCategory(categories, "music", { name: "Audio" });
  C.moveCategory(categories, "other", -1);
  const saved = JSON.stringify(categories);

  const reloaded = C.normalizeCategoryState(JSON.parse(saved), trees);
  assert.equal(JSON.stringify(reloaded), saved);
  // Deleting every category is respected too: defaults are not re-seeded
  assert.deepEqual(C.normalizeCategoryState([], trees), []);
});

test("malformed stored categories are repaired", () => {
  const trees = [
    makeTree("t1", ["ok", "ok", "missing", 7, null, "dup-name"]),
    { id: "t2", categoryIds: "programming" }, // not an array
    null,
  ];
  const categories = C.normalizeCategoryState(
    [
      null,
      "text",
      { id: "ok", name: "Valid", color: "nope", icon: "nope" },
      { id: "dup-name", name: " valid " }, // same name as "ok"
      { id: "ok", name: "Duplicate id" },
      { id: "blank", name: "   " },
      { name: "No Id" },
      { name: "No Id!" }, // slug clash
    ],
    trees
  );

  assert.deepEqual(categories.map((c) => c.id), ["ok", "cat-no-id", "cat-no-id-2"]);
  assert.equal(categories[0].color, C.DEFAULT_CATEGORY_COLOR);
  assert.equal(categories[0].icon, C.DEFAULT_CATEGORY_ICON);
  // Duplicate and dangling references are removed; the duplicate-name
  // category's trees are moved to the category it was merged into
  assert.deepEqual(trees[0].categoryIds, ["ok"]);
  assert.deepEqual(trees[1].categoryIds, []);
});

test("import merges categories by id and by name", () => {
  const local = defaults();
  C.createCategory(local, { name: "Robotics", color: "#111111" });
  const localRobotics = C.findCategoryByName(local, "Robotics");

  const idMap = C.mergeCategories(local, [
    { id: "programming", name: "Coding", color: "#000000", icon: "🚀" }, // same id
    { id: "cat-remote", name: "robotics", color: "#222222" }, // same name
    { id: "cat-new", name: "Woodworking", color: "#333333", icon: "🔨" }, // new
    { name: "" },
    "junk",
  ]);

  // Existing categories keep their local properties
  assert.equal(C.getCategoryById(local, "programming").name, "Programming");
  assert.equal(localRobotics.color, "#111111");
  assert.equal(idMap.get("programming"), "programming");
  assert.equal(idMap.get("cat-remote"), localRobotics.id);
  assert.equal(idMap.get("cat-new"), "cat-new");
  assert.deepEqual(C.getCategoryById(local, "cat-new"), {
    id: "cat-new",
    name: "Woodworking",
    color: "#333333",
    icon: "🔨",
  });
  assert.equal(local.filter((c) => c.name.toLowerCase() === "robotics").length, 1);

  const imported = makeTree("t9", ["cat-remote", "cat-new", "programming", "gone"]);
  C.normalizeTreeCategories(imported, local, idMap);
  assert.deepEqual(imported.categoryIds, [localRobotics.id, "cat-new", "programming"]);

  assert.equal(C.mergeCategories(local, undefined).size, 0);
  assert.equal(C.mergeCategories(local, { not: "an array" }).size, 0);
});

test("import applies the file's name, color and icon to matching ids", () => {
  const local = defaults();
  const trees = [makeTree("t1", ["music"])];
  C.createCategory(local, { name: "Robotics" });

  const idMap = C.importCategories(local, trees, [
    { id: "other", name: "Woodworking & Shop", color: "#92400E", icon: "🔨" },
    { id: "music", name: "robotics", color: "#000000" }, // name taken: keep name
    { id: "design", name: "Design", color: "not-a-color", icon: "bad" },
    { id: "cat-new", name: "Life Skills", color: "#123456", icon: "🍳" },
  ]);

  assert.deepEqual(C.getCategoryById(local, "other"), {
    id: "other",
    name: "Woodworking & Shop",
    color: "#92400E",
    icon: "🔨",
  });
  assert.equal(C.getCategoryById(local, "music").name, "Music");
  assert.equal(C.getCategoryById(local, "music").color, "#000000");
  assert.equal(C.getCategoryById(local, "design").color, "#8B5CF6"); // invalid ignored
  assert.equal(C.getCategoryById(local, "design").icon, "🎨");
  assert.equal(local.at(-1).id, "cat-new"); // new ones appended
  assert.equal(local.length, 8); // nothing removed, local order kept
  assert.equal(local[0].id, "programming");
  assert.equal(idMap.get("cat-new"), "cat-new");
});

test("the order of categories in an imported file cannot change assignments", () => {
  // The file renames "programming" to Coding and adds a new category that
  // reuses the old name. Both must stay separate, whatever the order.
  const fileCategories = [
    { id: "cat-new", name: "Programming", color: "#123456", icon: "💻" },
    { id: "programming", name: "Coding", color: "#3B82F6", icon: "💻" },
  ];
  const results = [fileCategories, [...fileCategories].reverse()].map((order) => {
    const local = defaults();
    const trees = [makeTree("local", ["design"])];
    const idMap = C.importCategories(local, trees, order);
    const imported = [makeTree("a", ["cat-new"]), makeTree("b", ["programming"])];
    imported.forEach((tree) => C.normalizeTreeCategories(tree, local, idMap));
    return imported.map((tree) =>
      C.getCategoriesForTree(tree, local).map((category) => category.name)
    );
  });

  assert.deepEqual(results[0], [["Programming"], ["Coding"]]);
  assert.deepEqual(results[1], results[0]);
});

test("import on a fresh start restores the file's categories exactly", () => {
  const backup = [
    { id: "cat-em", name: "Electromechanical", color: "#0F766E", icon: "🤖" },
    { id: "other", name: "Woodworking & Shop", color: "#92400E", icon: "🔨" },
    { id: "programming", name: "Programming", color: "#3B82F6", icon: "💻" },
  ];
  const local = defaults();
  C.importCategories(local, [], backup);
  assert.deepEqual(local, backup);

  // Not a fresh start once the user has trees or has changed a category
  const withTrees = defaults();
  C.importCategories(withTrees, [makeTree("t1", [])], backup);
  assert.equal(withTrees.length, 7);
  const customized = defaults();
  C.updateCategory(customized, "music", { color: "#000000" });
  C.importCategories(customized, [], backup);
  assert.equal(customized.length, 7);

  // A legacy file has no categories and changes nothing here
  const legacy = defaults();
  assert.equal(C.importCategories(legacy, [], undefined).size, 0);
  assert.equal(legacy.length, 6);
});

test("export and re-import round trip keeps categories and assignments", () => {
  const categories = defaults();
  const trees = [makeTree("t1", ["programming"], 2), makeTree("t2", [])];
  const { category } = C.createCategory(categories, { name: "Robotics", icon: "🤖" });
  C.setTreeCategory(trees[0], category.id, true);
  C.moveCategory(categories, category.id, -6);
  C.removeCategory(categories, trees, "fitness");
  const exported = JSON.parse(JSON.stringify({ categories, skillTrees: trees }));

  // Import into a fresh app
  const freshCategories = defaults();
  const freshTrees = [];
  const idMap = C.importCategories(freshCategories, freshTrees, exported.categories);
  exported.skillTrees.forEach((tree) => {
    C.normalizeTreeCategories(tree, freshCategories, idMap);
    freshTrees.push(tree);
  });

  assert.deepEqual(freshCategories, categories);
  assert.deepEqual(freshTrees, trees);
});

test("legacy import recreates missing categories by name", () => {
  const local = defaults();
  C.removeCategory(local, [], "music");
  C.createCategory(local, { name: "Fitness Training" });
  C.removeCategory(local, [], "fitness");
  C.createCategory(local, { name: "fitness" }); // same name, new id
  const localFitness = C.findCategoryByName(local, "Fitness");

  const trees = [
    { id: "a", category: "music" },
    { id: "b", category: "fitness" },
    { id: "c", category: "design" },
  ];
  trees.forEach((tree) => C.normalizeTreeCategories(tree, local));

  assert.deepEqual(trees[0].categoryIds, ["music"]);
  assert.equal(C.getCategoryById(local, "music").name, "Music");
  assert.deepEqual(trees[1].categoryIds, [localFitness.id]);
  assert.deepEqual(trees[2].categoryIds, ["design"]);
});

test("ids such as __proto__ cannot corrupt the import map", () => {
  const local = [];
  const idMap = C.mergeCategories(local, [{ id: "__proto__", name: "Proto" }]);
  assert.equal(idMap.get("__proto__"), "__proto__");
  const tree = { id: "t", categoryIds: ["__proto__", "constructor"] };
  C.normalizeTreeCategories(tree, local, idMap);
  assert.deepEqual(tree.categoryIds, ["__proto__"]);
});

test("chip text color always reaches WCAG AA contrast", () => {
  assert.equal(C.getReadableTextColor("#000000"), "#FFFFFF");
  assert.equal(C.getReadableTextColor("#FFFFFF"), "#000000");
  assert.equal(C.getReadableTextColor("garbage"), "#FFFFFF");

  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // Every default color, the app's random palette, and a sweep of grays
  const colors = [
    ...C.DEFAULT_CATEGORIES.map((c) => c.color),
    "#EF4444", "#F97316", "#EAB308", "#84CC16", "#14B8A6", "#06B6D4", "#6366F1", "#D946EF",
    ...Array.from({ length: 16 }, (_, i) => "#" + (i * 17).toString(16).padStart(2, "0").repeat(3)),
  ];
  colors.forEach((color) => {
    assert.ok(contrast(color, C.getReadableTextColor(color)) >= 4.5, color);
  });
});

test("escapeHTML escapes markup characters", () => {
  assert.equal(
    C.escapeHTML(`<img src=x onerror="a('b')">&`),
    "&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;"
  );
});
