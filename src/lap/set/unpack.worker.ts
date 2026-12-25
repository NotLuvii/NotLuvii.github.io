import { cut, type Job } from "./unpack";

/* Unpacks a recording's frames away from the page. */
addEventListener("message", (e: MessageEvent<Job & { id: number }>) => {
  const { id, ...job } = e.data;
  cut(job).then(
    (picture) => (postMessage as (m: unknown, t: Transferable[]) => void)({ id, picture }, [picture]),
    () => postMessage({ id }),
  );
});
