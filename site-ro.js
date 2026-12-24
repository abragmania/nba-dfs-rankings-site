// Whether this page is the public site. There his role marks, his In on a man the news has Out and his typed minutes work as in the app, kept in the visitor's own browser (site-src/my-minutes.js, since
// 12-18; before it they were drawn disabled). What stays read-only is the depth chart's drags and the standing Minutes overrides: a visitor's drag would be Adam's standing chart moved.
/** Whether this page is the public site (site-src/site.js marks its root). */
export const onSite = () =>
  typeof document !== "undefined" && document.documentElement?.classList?.contains("is-site") === true;
