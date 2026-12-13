import { json } from "./engine.js";
export async function modLoaderVersions(instance, loader) {
  const mc = encodeURIComponent(instance.minecraft);
  if (loader === "Fabric" || loader === "Quilt") {
    const base =
      loader === "Fabric"
        ? "https://meta.fabricmc.net/v2"
        : "https://meta.quiltmc.org/v3";
    const list = await json(`${base}/versions/loader/${mc}`);
    return list
      .map((x) => ({
        version: x.loader.version,
        stable: x.loader.stable !== false,
      }))
      .slice(0, 40);
  }
  if (loader === "Forge") {
    const data = await json(
      "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json",
    );
    return [
      ...new Set(
        [
          data.promos[instance.minecraft + "-recommended"],
          data.promos[instance.minecraft + "-latest"],
        ].filter(Boolean),
      ),
    ].map((version) => ({ version, stable: true }));
  }
  if (loader === "NeoForge") {
    const response = await fetch(
      "https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml",
      { signal: AbortSignal.timeout(45000) },
    );
    if (!response.ok) throw new Error("Не удалось получить версии NeoForge");
    const prefix = instance.minecraft.startsWith("1.")
      ? instance.minecraft.slice(2).split(".").slice(0, 2)
      : instance.minecraft.split(".").slice(0, 2);
    if (prefix.length === 1) prefix.push("0");
    return [...(await response.text()).matchAll(/<version>([^<]+)<\/version>/g)]
      .map((m) => m[1])
      .filter((v) => v.startsWith(prefix.join(".") + "."))
      .reverse()
      .slice(0, 40)
      .map((version) => ({ version, stable: !version.includes("-") }));
  }
  throw new Error("Неизвестный загрузчик модов");
}
