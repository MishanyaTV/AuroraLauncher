const plural = new Intl.PluralRules("ru");
export const countMods = (count) =>
  `${count} ${{ one: "мод", few: "мода", many: "модов", other: "модов" }[plural.select(count)]}`;
