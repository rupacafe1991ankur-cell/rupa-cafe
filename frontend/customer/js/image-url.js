// Keep original upload URLs in the menu and editor. Only resize display copies.
function cafeThumbnail(url) {
  if (typeof url !== "string") return url;
  return url.replace(/^(https:\/\/res\.cloudinary\.com\/[\w-]+\/image\/upload\/)(?=v\d+\/)/,
    "$1f_auto,q_auto,w_640,c_limit/");
}
document.addEventListener("error", event => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement)) return;
  const tag = /\/upload\/f_auto,q_auto,w_(640|800|1600),c_limit\//;
  if (image.src.startsWith("https://res.cloudinary.com/") && tag.test(image.src)) {
    event.stopImmediatePropagation();
    image.src = image.src.replace(tag, "/upload/");
  }
}, true);
