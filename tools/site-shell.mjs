import { brandLogoFile } from "./brand-logo.mjs";

const pages = [
  { href: "/", label: "Accueil" },
  { href: "/about", label: "&Agrave; propos" },
  {
    href: "/services",
    label: "Services",
    menu: {
      eyebrow: "Expertises",
      title: "Ing&eacute;nierie et maintenance &agrave; chaque &eacute;tape",
      copy: "Une approche bureau d'&eacute;tudes + terrain pour fiabiliser les &eacute;quipements, acc&eacute;l&eacute;rer les reprises et structurer la maintenance.",
      ctaLabel: "Voir tous les services"
    },
    dropdown: [
      {
        href: "/service-conception",
        label: "Conception m&eacute;canique",
        description: "Avant-projets, cin&eacute;matiques, implantation et dossiers de fabrication."
      },
      {
        href: "/service-calcul",
        label: "Calcul et validation",
        description: "Dimensionnement, calculs de structure et validation des hypoth&egrave;ses techniques."
      },
      {
        href: "/service-fiabilisation",
        label: "Industrialisation et fiabilisation",
        description: "Plans d'actions cibl&eacute;s sur la disponibilit&eacute;, la s&eacute;curit&eacute; et la robustesse."
      },
      {
        href: "/service-preventive",
        label: "Maintenance pr&eacute;ventive",
        description: "Gammes, p&eacute;riodicit&eacute;s et standardisation des interventions pr&eacute;ventives."
      },
      {
        href: "/service-predictive",
        label: "Maintenance pr&eacute;dictive",
        description: "Suivi d'&eacute;tat, signaux faibles et priorisation avant panne."
      },
      {
        href: "/service-corrective",
        label: "Maintenance corrective",
        description: "Analyse de d&eacute;faillance, remise en route et r&eacute;duction durable des r&eacute;currences."
      }
    ]
  },
  {
    href: "/industries",
    label: "Secteurs",
    menu: {
      eyebrow: "Applications",
      title: "Des contextes diff&eacute;rents, une m&ecirc;me exigence",
      copy: "Nous adaptons les &eacute;tudes et la maintenance aux contraintes de cadence, d'environnement, de s&eacute;curit&eacute; et d'exploitation.",
      ctaLabel: "Voir tous les secteurs"
    },
    dropdown: [
      {
        href: "/secteur-lignes",
        label: "Lignes de production",
        description: "Cadences, synchronisation de postes et fiabilit&eacute; des flux continus."
      },
      {
        href: "/secteur-equipements",
        label: "&Eacute;quipements industriels",
        description: "Machines critiques, retrofit et prolongation du cycle de vie."
      },
      {
        href: "/secteur-machines",
        label: "Machines sp&eacute;ciales",
        description: "M&eacute;canismes sur mesure, automatismes et contraintes fonctionnelles fortes."
      },
      {
        href: "/secteur-infrastructures",
        label: "Ateliers et infrastructures",
        description: "Utilit&eacute;s, manutention, postes supports et environnements techniques."
      }
    ]
  },
  { href: "/projects", label: "Projets", childrenPrefix: "/projet-" },
  { href: "/blog", label: "Blog", childrenPrefix: "/blog-" },
  { href: "/presse", label: "Presse", childrenPrefix: "/presse-" },
  { href: "/contact", label: "Contact" }
];

function brandMarkup() {
  return `<a class="wordmark" href="/" aria-label="ExoMaintenance, accueil">
    <img src="/${brandLogoFile}" width="760" height="200" alt="ExoMaintenance — Bureau d’études &amp; maintenance">
  </a>`;
}

function navMarkup(currentPage) {
  return pages.map((page) => {
    const current = page.href === currentPage;
    const childCurrent = page.dropdown?.some((sub) => sub.href === currentPage) ||
      (page.childrenPrefix && currentPage.startsWith(page.childrenPrefix));
    const link = `<a class="mast-link${current || childCurrent ? " current" : ""}" href="${page.href}" ${current ? 'aria-current="page"' : ""}>${page.label}</a>`;
    if (!page.dropdown) return link;
    const id = `menu-${page.href.slice(1)}`;
    const items = page.dropdown.map((sub) => `<a href="${sub.href}" ${sub.href === currentPage ? 'aria-current="page"' : ""}>
      <strong>${sub.label}</strong><small>${sub.description}</small>
    </a>`).join("");
    return `<div class="mast-group">
      <div class="mast-row">${link}<button type="button" data-menu-trigger aria-expanded="false" aria-controls="${id}" aria-label="Sous-menu ${page.label}"><span class="mast-chevron" aria-hidden="true"></span></button></div>
      <div class="mast-submenu" id="${id}">
        <div class="mast-intro"><h2>${page.menu.title}</h2><p>${page.menu.copy}</p><a href="${page.href}">${page.menu.ctaLabel} <span aria-hidden="true">›</span></a></div>
        <div class="mast-subitems">${items}</div>
      </div>
    </div>`;
  }).join("");
}

export function headerMarkup(currentPage, mainId) {
  return `<header class="masthead">
    <a class="skip-content" href="#${mainId}">Aller au contenu principal</a>
    <div class="masthead-inner">
      ${brandMarkup()}
      <button class="mobile-menu" type="button" aria-controls="main-navigation" aria-expanded="false" aria-label="Ouvrir le menu"><span></span><span></span><span></span></button>
      <nav class="mast-nav" id="main-navigation" aria-label="Navigation principale">${navMarkup(currentPage)}</nav>
      <a class="mast-contact" href="/contact">Demander un devis <span aria-hidden="true">›</span></a>
    </div>
  </header>`;
}

export function footerMarkup(year) {
  const services = pages.find((page) => page.href === "/services").dropdown;
  const footerLinks = (items) => items.map((item) => `<a href="${item.href}">${item.label}</a>`).join("");
  const companyPages = pages.filter((page) => page.href !== "/services");
  return `<footer class="site-end">
    <div class="site-end-inner">
      <div class="end-brand">${brandMarkup()}<p>Bureau d’études mécaniques et maintenance industrielle.</p></div>
      <div><h2>Nos expertises</h2><div class="end-links">${footerLinks(services)}</div></div>
      <div><h2>Entreprise</h2><div class="end-links">${footerLinks(companyPages)}</div></div>
      <div><h2>Contact</h2><div class="end-links">
        <a href="mailto:contact@exomaintenance.fr">contact@exomaintenance.fr</a>
        <a href="mailto:projets@exomaintenance.fr">projets@exomaintenance.fr</a>
        <a href="tel:+33758551524">+33 7 58 55 15 24</a></div>
        <form class="end-newsletter" data-newsletter-form hidden>
          <label class="sr-only" for="newsletter-email">Votre adresse e-mail</label>
          <input id="newsletter-email" type="email" name="email" autocomplete="email" placeholder="Votre e-mail" required>
          <button type="submit">Newsletter</button>
        </form><p class="end-status" role="status" data-newsletter-status></p>
      </div>
    </div>
    <div class="end-legal">© ${year} ExoMaintenance. Tous droits réservés.</div>
  </footer>`;
}
