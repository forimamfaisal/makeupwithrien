export const indonesianPackageLabel = (name) =>
  name.replace(/ · (\d+) people(?=$|\r?\n)/g, " · $1 orang");
