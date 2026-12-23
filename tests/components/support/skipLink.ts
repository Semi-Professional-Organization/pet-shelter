/** The element a skip link points at. Throws when the page has no such element. */
export function skipTarget(link: HTMLElement): HTMLElement {
  const href = link.getAttribute("href") ?? "";
  const target = href.startsWith("#") ? document.getElementById(href.slice(1)) : null;
  if (!target) throw new Error(`The skip link points at "${href}", which the page does not have.`);
  return target;
}
