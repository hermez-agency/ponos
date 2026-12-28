import type { WorkflowIcon } from "./types"

/* What the picker of a node's icon offers, by theme, and the words each is
 * found by: in French and in English at once, whatever the page speaks — an
 * icon is looked for by the word that comes to mind. The first word of a
 * language is what the icon is called in it.
 *
 * Fetched when the picker opens, and by nothing else. */

/** Its value in the graph, then its words in French and in English, comma-separated. */
export type Choice<Value extends string = string> = readonly [value: Value, fr: string, en: string]
export interface Theme<Value extends string = string> {
  /** A key of the dictionary. */
  title: string
  choices: readonly Choice<Value>[]
}

export const ICON_THEMES: readonly Theme<WorkflowIcon>[] = [
  {
    title: "Writing and documents",
    choices: [
      ["file-text", "document, page, fichier", "document, page, file"],
      ["pen-line", "rédiger, écrire, stylo", "write, draft, pen"],
      ["notebook-pen", "carnet, notes", "notebook, notes"],
      ["book-open", "livre, guide, lire", "book, guide, read"],
      ["newspaper", "journal, article, actualité, presse", "newspaper, article, news, press"],
      ["quote", "citation, avis", "quote, testimonial"],
      ["languages", "traduire, traduction, langue", "translate, translation, language"],
      ["spell-check", "orthographe, relire, corriger", "spelling, proofread"],
      ["clipboard-list", "liste, compte rendu, consigne", "list, report, brief"],
      ["sticky-note", "note, mémo", "note, memo"],
      ["signature", "signer, contrat, signature", "sign, contract"],
      ["paperclip", "pièce jointe, trombone", "attachment, clip"],
      ["folder", "dossier, classer", "folder, file"],
    ],
  },
  {
    title: "Code and systems",
    choices: [
      ["code", "code, développer, programmer", "code, develop, program"],
      ["terminal", "terminal, commande, script", "terminal, command, script"],
      ["bug", "bug, erreur, anomalie", "bug, error, defect"],
      ["git-branch", "branche, condition, si", "branch, condition, if"],
      ["git-merge", "fusionner, merge", "merge"],
      ["git-pull-request", "pull request, revue de code", "pull request, code review"],
      ["database", "base de données, stocker", "database, store"],
      ["server", "serveur, hébergement", "server, hosting"],
      ["cloud", "nuage, cloud, en ligne", "cloud, online"],
      ["cpu", "processeur, machine, calcul", "processor, machine, compute"],
      ["package", "paquet, version, livrer, colis", "package, release, ship, parcel"],
      ["wrench", "réparer, outil, maintenance", "repair, tool, maintenance"],
      ["test-tube", "tester, essai, expérience", "test, experiment"],
      ["webhook", "webhook, déclencheur, api", "webhook, trigger, api"],
      ["plug", "brancher, connexion, intégration", "plug, connect, integration"],
      ["bot", "robot, automatique, agent, ia", "robot, automatic, agent, ai"],
    ],
  },
  {
    title: "Messages",
    choices: [
      ["message-square-text", "message, prompt, consigne", "message, prompt"],
      ["messages-square", "discussion, conversation, support", "discussion, conversation, support"],
      ["mail", "e-mail, courrier, lettre", "email, mail, letter"],
      ["send", "envoyer, expédier", "send"],
      ["megaphone", "annoncer, publier, communication", "announce, publish, communication"],
      ["phone", "téléphone, appel", "phone, call"],
      ["bell", "notification, cloche, prévenir", "notification, bell, notify"],
      ["at-sign", "arobase, mention, adresse", "at, mention, address"],
      ["share-2", "partager, réseau social", "share, social network"],
      ["rss", "flux, abonnement, blog", "feed, subscription, blog"],
      ["inbox", "boîte de réception, recevoir", "inbox, receive"],
      ["globe", "web, site, internet, monde", "web, site, internet, world"],
    ],
  },
  {
    title: "People",
    choices: [
      ["user", "personne, client, utilisateur", "person, customer, user"],
      ["users", "équipe, clients, groupe", "team, customers, group"],
      ["user-plus", "inviter, recruter, inscription", "invite, hire, sign up"],
      ["handshake", "accord, partenaire, vente", "agreement, partner, deal"],
      ["graduation-cap", "formation, apprendre, école", "training, learn, school"],
      ["heart", "aimer, fidélité, santé", "love, loyalty, health"],
      ["smile", "satisfaction, content, humeur", "satisfaction, happy, mood"],
      ["thumbs-up", "approuver, avis positif, pouce", "approve, positive review, like"],
      ["hand", "main, manuel, stop", "hand, manual, stop"],
      ["stethoscope", "diagnostic, médecin, santé", "diagnosis, doctor, health"],
    ],
  },
  {
    title: "Money and sales",
    choices: [
      ["euro", "euro, prix, argent", "euro, price, money"],
      ["credit-card", "carte bancaire, paiement", "credit card, payment"],
      ["receipt", "facture, reçu, comptabilité", "invoice, receipt, accounting"],
      ["wallet", "portefeuille, budget", "wallet, budget"],
      ["piggy-bank", "économies, épargne", "savings"],
      ["shopping-cart", "panier, achat, commande", "cart, purchase, order"],
      ["store", "boutique, magasin", "shop, store"],
      ["tag", "étiquette, prix, catégorie", "label, price, category"],
      ["percent", "remise, promotion, pourcentage", "discount, promotion, percentage"],
      ["gift", "cadeau, offre", "gift, offer"],
      ["truck", "livraison, transport", "delivery, transport"],
      ["briefcase", "travail, entreprise, mission", "work, business, assignment"],
    ],
  },
  {
    title: "Data and analysis",
    choices: [
      ["search", "chercher, recherche, loupe", "search, find, research"],
      ["chart-column", "graphique, statistiques, barres", "chart, statistics, bars"],
      ["chart-line", "courbe, évolution, tendance", "line chart, evolution, trend"],
      ["chart-pie", "camembert, répartition", "pie chart, breakdown"],
      ["trending-up", "croissance, hausse, progression", "growth, rise, progress"],
      ["table", "tableau, tableur, données", "table, spreadsheet, data"],
      ["calculator", "calculer, calculatrice", "calculate, calculator"],
      ["filter", "filtrer, trier", "filter, sort"],
      ["gauge", "mesure, performance, vitesse", "measure, performance, speed"],
      ["scale", "balance, comparer, juridique", "balance, compare, legal"],
      ["microscope", "analyser, examiner, étude", "analyse, examine, study"],
      ["binoculars", "veille, surveiller, concurrence", "watch, monitoring, competitors"],
    ],
  },
  {
    title: "Images and creation",
    choices: [
      ["image", "image, photo, visuel", "image, picture, visual"],
      ["camera", "appareil photo, capture", "camera, capture"],
      ["video", "vidéo, film, enregistrer", "video, film, record"],
      ["mic", "micro, voix, podcast", "microphone, voice, podcast"],
      ["music", "musique, son, audio", "music, sound, audio"],
      ["palette", "couleurs, design, charte", "colours, design, brand"],
      ["brush", "pinceau, dessiner, peindre", "brush, draw, paint"],
      ["shapes", "formes, maquette, graphisme", "shapes, mockup, graphics"],
      ["layout-template", "mise en page, gabarit, interface", "layout, template, interface"],
      ["wand-sparkles", "générer, baguette magique, retouche", "generate, magic wand, retouch"],
      ["sparkles", "nouveauté, magie, améliorer", "new, magic, improve"],
      ["lightbulb", "idée, ampoule, proposer", "idea, bulb, suggest"],
    ],
  },
  {
    title: "Time and planning",
    choices: [
      ["calendar", "calendrier, date, semaine", "calendar, date, week"],
      ["clock", "heure, horloge, attendre", "time, clock, wait"],
      ["timer", "minuteur, durée, délai", "timer, duration, deadline"],
      ["hourglass", "sablier, patienter", "hourglass, wait"],
      ["repeat", "répéter, boucle, récurrence", "repeat, loop, recurrence"],
      ["target", "objectif, cible, but", "goal, target, aim"],
      ["flag", "étape, drapeau, jalon", "step, flag, milestone"],
      ["list-checks", "tâches, liste de contrôle, vérifier", "tasks, checklist, check"],
      ["kanban", "tableau, projet, organisation", "board, project, organisation"],
      ["map", "plan, carte, feuille de route", "map, plan, roadmap"],
      ["archive", "archiver, ranger, conserver", "archive, store, keep"],
    ],
  },
  {
    title: "Decisions and safety",
    choices: [
      ["split", "aiguillage, choix, séparer", "switch, choice, split"],
      ["circle-help", "question, demander, aide", "question, ask, help"],
      ["circle-check", "valider, terminé, réussi", "validate, done, success"],
      ["triangle-alert", "attention, alerte, risque", "warning, alert, risk"],
      ["siren", "urgence, incident, alarme", "emergency, incident, alarm"],
      ["shield-check", "sécurité, protéger, conformité", "security, protect, compliance"],
      ["lock", "verrou, confidentiel, privé", "lock, confidential, private"],
      ["key-round", "clé, accès, mot de passe", "key, access, password"],
      ["eye", "voir, relire, surveiller", "see, review, watch"],
      ["gavel", "juger, décision, loi", "judge, decision, law"],
      ["trash-2", "supprimer, nettoyer, corbeille", "delete, clean, bin"],
    ],
  },
  {
    title: "Places and objects",
    choices: [
      ["house", "maison, accueil, logement", "house, home, housing"],
      ["building-2", "bâtiment, entreprise, bureau", "building, company, office"],
      ["factory", "usine, production, industrie", "factory, production, industry"],
      ["map-pin", "lieu, adresse, position", "place, address, location"],
      ["plane", "avion, voyage", "plane, travel"],
      ["car", "voiture, déplacement", "car, trip"],
      ["rocket", "fusée, lancement, démarrer", "rocket, launch, start"],
      ["trophy", "trophée, victoire, meilleur", "trophy, win, best"],
      ["star", "étoile, favori, note", "star, favourite, rating"],
      ["zap", "éclair, rapide, énergie", "lightning, fast, energy"],
      ["flame", "flamme, tendance, chaud", "flame, trending, hot"],
      ["leaf", "feuille, nature, écologie", "leaf, nature, ecology"],
      ["sun", "soleil, jour, météo", "sun, day, weather"],
      ["coffee", "café, pause", "coffee, break"],
      ["utensils", "repas, restaurant, cuisine", "meal, restaurant, cooking"],
      ["puzzle", "puzzle, extension, assembler", "puzzle, extension, assemble"],
    ],
  },
]

/** Any other emoji is taken too, typed or pasted in the search. */
export const EMOJI_THEMES: readonly Theme[] = [
  {
    title: "Work and documents",
    choices: [
      ["📝", "rédiger, note, écrire", "write, note, draft"],
      ["📄", "page, document", "page, document"],
      ["📚", "livres, guide, documentation", "books, guide, documentation"],
      ["📖", "livre, lire", "book, read"],
      ["📰", "journal, article", "newspaper, article"],
      ["📌", "épingle, important", "pin, important"],
      ["📎", "pièce jointe, trombone", "attachment, clip"],
      ["🗂️", "classer, dossiers", "file, folders"],
      ["📋", "liste, presse-papiers", "list, clipboard"],
      ["✏️", "crayon, corriger", "pencil, edit"],
      ["🌍", "monde, traduire, international", "world, translate, international"],
      ["💼", "travail, mission", "work, business"],
    ],
  },
  {
    title: "Code and systems",
    choices: [
      ["💻", "ordinateur, coder", "computer, code"],
      ["🐛", "bug, anomalie", "bug, defect"],
      ["🛠️", "outils, réparer", "tools, repair"],
      ["🔧", "clé, régler, maintenance", "wrench, fix, maintenance"],
      ["⚙️", "réglages, automatique", "settings, automatic"],
      ["🧪", "tester, essai", "test, experiment"],
      ["🤖", "robot, agent, ia", "robot, agent, ai"],
      ["📦", "paquet, livrer", "package, ship"],
      ["🔌", "brancher, intégration", "plug, integration"],
      ["🗄️", "base de données, archives", "database, archive"],
      ["🔒", "verrou, sécurité", "lock, security"],
      ["🔑", "clé, accès", "key, access"],
    ],
  },
  {
    title: "Messages and people",
    choices: [
      ["💬", "message, discussion", "message, chat"],
      ["📣", "annoncer, publier", "announce, publish"],
      ["✉️", "e-mail, courrier", "email, mail"],
      ["📨", "recevoir, message reçu", "receive, incoming message"],
      ["📞", "téléphone, appel", "phone, call"],
      ["🔔", "notification, cloche", "notification, bell"],
      ["👥", "équipe, clients", "team, customers"],
      ["👤", "personne, client", "person, customer"],
      ["🤝", "accord, partenaire", "agreement, partner"],
      ["🧑‍💻", "développeur, technique", "developer, technical"],
      ["🎓", "formation, apprendre", "training, learn"],
      ["🙏", "merci, demander", "thanks, ask"],
    ],
  },
  {
    title: "Money and data",
    choices: [
      ["💶", "euro, argent", "euro, money"],
      ["💳", "carte bancaire, paiement", "credit card, payment"],
      ["🧾", "facture, reçu", "invoice, receipt"],
      ["💰", "budget, bénéfice", "budget, profit"],
      ["🛒", "panier, achat", "cart, purchase"],
      ["🏷️", "étiquette, prix", "label, price"],
      ["🎁", "cadeau, offre", "gift, offer"],
      ["🚚", "livraison, transport", "delivery, transport"],
      ["📊", "graphique, statistiques", "chart, statistics"],
      ["📈", "croissance, hausse", "growth, rise"],
      ["📉", "baisse, recul", "decline, drop"],
      ["🧮", "calculer, compter", "calculate, count"],
    ],
  },
  {
    title: "Time and decisions",
    choices: [
      ["📅", "calendrier, date", "calendar, date"],
      ["⏰", "réveil, heure", "alarm, time"],
      ["⏳", "sablier, attendre", "hourglass, wait"],
      ["🔁", "répéter, boucle", "repeat, loop"],
      ["🎯", "objectif, cible", "goal, target"],
      ["🏁", "arrivée, terminer", "finish, end"],
      ["✅", "valider, terminé", "validate, done"],
      ["❌", "refuser, non", "refuse, no"],
      ["❓", "question, demander", "question, ask"],
      ["⚠️", "attention, risque", "warning, risk"],
      ["🚨", "urgence, incident", "emergency, incident"],
      ["🚦", "feu, étape, contrôle", "traffic light, gate, check"],
      ["⚖️", "balance, juridique", "balance, legal"],
      ["👀", "relire, regarder", "review, look"],
      ["👍", "approuver, d’accord", "approve, agree"],
      ["🗑️", "supprimer, nettoyer", "delete, clean"],
    ],
  },
  {
    title: "Images and ideas",
    choices: [
      ["🎨", "design, couleurs", "design, colours"],
      ["🖼️", "image, visuel", "image, visual"],
      ["📷", "photo, capture", "photo, capture"],
      ["🎬", "vidéo, film", "video, film"],
      ["🎙️", "micro, podcast", "microphone, podcast"],
      ["🎵", "musique, son", "music, sound"],
      ["💡", "idée, ampoule", "idea, bulb"],
      ["✨", "nouveauté, améliorer", "new, improve"],
      ["🔍", "chercher, recherche", "search, research"],
      ["🔬", "analyser, étude", "analyse, study"],
      ["🧠", "réfléchir, stratégie", "think, strategy"],
      ["🧩", "puzzle, assembler", "puzzle, assemble"],
    ],
  },
  {
    title: "Places and nature",
    choices: [
      ["🚀", "fusée, lancement", "rocket, launch"],
      ["🏠", "maison, accueil", "house, home"],
      ["🏢", "entreprise, bureau", "company, office"],
      ["🏭", "usine, production", "factory, production"],
      ["📍", "lieu, adresse", "place, address"],
      ["✈️", "avion, voyage", "plane, travel"],
      ["🏆", "trophée, victoire", "trophy, win"],
      ["⭐", "étoile, avis", "star, review"],
      ["🔥", "urgent, tendance, feu", "urgent, trending, fire"],
      ["⚡", "rapide, énergie", "fast, energy"],
      ["🌱", "pousse, débuter, écologie", "seedling, start, ecology"],
      ["🌿", "nature, jardin", "nature, garden"],
      ["☀️", "soleil, matin", "sun, morning"],
      ["🌙", "lune, nuit", "moon, night"],
      ["☕", "café, pause", "coffee, break"],
      ["🍽️", "repas, restaurant", "meal, restaurant"],
      ["🐾", "animaux, pattes", "animals, paws"],
      ["❤️", "cœur, aimer", "heart, love"],
    ],
  },
]

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()

/** What a choice is called. */
export const calledIn = ([, fr, en]: Choice, language: string): string => (language === "fr" ? fr : en).split(",")[0] ?? ""

/** The themes with only what answers the search — every word of it, in either language; a theme found by its title keeps all. */
export function searched<Value extends string>(
  themes: readonly Theme<Value>[],
  query: string,
  titled: (title: string) => string = (title) => title
): Theme<Value>[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  if (!words.length) return [...themes]
  const answers = (text: string) => words.every((word) => plain(text).includes(word))
  return themes
    .map(({ title, choices }) => ({
      title,
      choices: answers(`${title} ${titled(title)}`) ? choices : choices.filter((choice) => answers(choice.join(" "))),
    }))
    .filter(({ choices }) => choices.length > 0)
}

/** The one emoji a search is, when it is one: what a phone's keyboard or a paste gives. */
export const emojiIn = (query: string): string => (/^\p{RGI_Emoji}$/v.test(query.trim()) ? query.trim() : "")
