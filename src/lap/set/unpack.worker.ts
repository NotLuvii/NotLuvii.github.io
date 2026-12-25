import { type Answer, type Ask, createStore, cut } from "./unpack";

/* Fetches, keeps and unpacks the recordings' frames away from the page. */
const store = createStore();
const say = (a: Answer, give: Transferable[] = []) => (postMessage as (m: Answer, t: Transferable[]) => void)(a, give);
addEventListener("message", ({ data }: MessageEvent<Ask>) => {
  if ("load" in data) store.load(data.load, data.frames, (index, ok) => say({ key: data.load, index, ok }));
  else if ("drop" in data) store.drop(data.drop);
  else
    store
      .file(data.key, data.index)
      .then((f) => cut(f, data.job))
      .then(
        (picture) => say({ cut: data.cut, picture }, [picture]),
        () => say({ cut: data.cut }),
      );
});
