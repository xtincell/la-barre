/* epingle.js — poser un point sur un visuel, du doigt comme de la souris.
 *
 * Le geste était écrit dans l'écran d'annotation, et nulle part ailleurs : la
 * page que le client ouvre depuis son lien de revue (revue-client.js) en a
 * besoin aussi, sur un téléphone. Il vit donc ici, sans dépendance : ni O, ni
 * DEPOT, seulement le DOM. Un toucher se lit comme un clic (le navigateur
 * envoie « click » après un toucher bref, et rien pendant un défilement).
 *
 * La position se dit en pourcentage du cadre, au dixième, entre 0 et 100 :
 * elle tient quelle que soit la taille à laquelle le visuel est montré.
 *
 * Le repère reste petit sur l'image, mais se touche au doigt : la feuille de
 * style de l'hôte l'entoure d'une zone de 44 px (planche.css, .an-point ;
 * revue-client.css, .rc-point).
 *
 * Aucun effet au chargement : rien ne se lit ni ne s'écrit avant qu'un écran
 * ne l'appelle.
 */

window.EPINGLE = (function () {
  function arrondi(v) { return Math.round(Math.min(100, Math.max(0, v)) * 10) / 10; }

  /* La position d'un clic ou d'un toucher dans un cadre, en pourcentage. */
  function position(evenement, cadre) {
    var r = cadre.getBoundingClientRect();
    if (!r || !r.width || !r.height) return null;
    return { x: arrondi(((evenement.clientX - r.left) / r.width) * 100),
      y: arrondi(((evenement.clientY - r.top) / r.height) * 100) };
  }

  /* Une toile : le visuel, et les points posés dessus.
   *
   *   contenu      le nœud du visuel (une image, une page)
   *   classe       la classe de la toile (« an-toile », « rc-toile »)
   *   classePoint  la classe d'un repère (« an-point », « rc-point »)
   *   poser(x, y)  appelé quand on touche le visuel hors d'un repère
   *   choisir(p)   appelé quand on touche un repère
   *   points       [{ x, y, libelle, titre, classes, ... }] ; un point sans
   *                position (un instant sur un film) ne se dessine pas
   *
   * Rend { noeud, dessiner(points) }. */
  function toile(o) {
    o = o || {};
    var t = document.createElement("div");
    t.className = o.classe || "ep-toile";
    if (o.contenu) t.appendChild(o.contenu);
    if (o.poser) {
      t.addEventListener("click", function (e) {
        if (e.target && e.target.closest && e.target.closest("[data-epingle]")) return;
        var p = position(e, t);
        if (p) o.poser(p.x, p.y, e);
      });
    }
    function dessiner(points) {
      Array.prototype.slice.call(t.querySelectorAll("[data-epingle]")).forEach(function (n) {
        if (n.parentNode) n.parentNode.removeChild(n);
      });
      (points || []).forEach(function (pt, i) {
        if (!pt || typeof pt.x !== "number" || typeof pt.y !== "number") return;
        var b = document.createElement("button");
        b.type = "button";
        b.setAttribute("data-epingle", "");
        b.className = [o.classePoint || "ep-point"].concat(pt.classes || []).join(" ");
        b.style.left = pt.x + "%";
        b.style.top = pt.y + "%";
        var libelle = pt.libelle !== undefined && pt.libelle !== null ? String(pt.libelle) : String(i + 1);
        b.textContent = libelle;
        if (pt.titre) b.title = pt.titre;
        b.setAttribute("aria-label", "Point " + libelle + (pt.titre ? " : " + pt.titre : ""));
        if (o.choisir) b.addEventListener("click", function (e) { e.stopPropagation(); o.choisir(pt, i); });
        t.appendChild(b);
      });
    }
    dessiner(o.points);
    return { noeud: t, dessiner: dessiner };
  }

  return { position: position, toile: toile };
})();
