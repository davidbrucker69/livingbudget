// Localized marketing pages for Spanish, French, German, and Portuguese (/{locale}, /{locale}/personal,
// /{locale}/business, /{locale}/answers). Prices stay in US dollars with two decimals. The brand names
// Living Budget and Werks For You stay in English.

export const LOCALES = ["es", "fr", "de", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export type LocalePage = "home" | "personal" | "business" | "answers";

export const isLocale = (s: string): s is Locale => (LOCALES as readonly string[]).includes(s);

export const OG_LOCALE: Record<Locale, string> = { es: "es_ES", fr: "fr_FR", de: "de_DE", pt: "pt_BR" };
export const LANGUAGE_NAMES: Record<Locale | "en", string> = { en: "English", es: "Español", fr: "Français", de: "Deutsch", pt: "Português" };

export interface QA {
  q: string;
  a: string;
}
export interface Point {
  title: string;
  body: string;
}

export interface LocaleCopy {
  name: string;
  pending: string;
  ui: {
    nav: { personal: string; business: string; answers: string; signin: string; trial: string; trialShort: string; primary: string };
    switchLabel: string;
    englishNote: string;
    how: string;
    pricing: string;
    footer: { home: string; personal: string; business: string; answers: string; tools: string; mcp: string; signin: string; privacy: string; terms: string };
    tagline: string;
    cta: { trial: string; free: string; freeShort: string; freeNote: string; checkup: string; mcp: string; answers: string; personal: string; business: string; cardNote: string };
  };
  home: {
    title: string; description: string; kicker: string; h1: string; lead: string; webapp: string;
    howTitle: string; steps: Point[]; whoTitle: string; personalCard: Point; businessCard: Point; pricingTitle: string; pricingLead: string;
  };
  personal: { title: string; description: string; kicker: string; h1: string; lead: string; pointsTitle: string; points: Point[] };
  business: {
    title: string; description: string; kicker: string; h1: string; lead: string; pointsTitle: string; points: Point[];
    werksTitle: string; werks: string; werksNote: string;
  };
  answers: { title: string; description: string; kicker: string; h1: string; lead: string; shortLabel: string; moreEnglish: string; faqs: QA[] };
  pricing: {
    personalName: string; businessName: string; multiName: string; or: string; month: string; year: string;
    personalBullets: string[]; businessBullets: string[]; multiBullets: string[];
  };
}

export const LOCALE_COPY: Record<Locale, LocaleCopy> = {
  "es": {
    "name": "Español",
    "pending": "Patente pendiente",
    "ui": {
      "nav": {
        "personal": "Personal",
        "business": "Empresas",
        "answers": "Preguntas",
        "signin": "Iniciar sesión",
        "trial": "Prueba gratis de 30 días",
        "trialShort": "Probar gratis",
        "primary": "Principal"
      },
      "switchLabel": "Idioma",
      "englishNote": "Algunas páginas, como el registro, la herramienta gratuita y la configuración del conector de IA, están en inglés por ahora.",
      "how": "Cómo funciona",
      "pricing": "Precios",
      "footer": {
        "home": "Inicio",
        "personal": "Personal",
        "business": "Empresas",
        "answers": "Preguntas y respuestas",
        "tools": "Herramientas gratis",
        "mcp": "Conector de IA (MCP)",
        "signin": "Iniciar sesión",
        "privacy": "Privacidad",
        "terms": "Términos"
      },
      "tagline": "Hecho para la vida.",
      "cta": {
        "trial": "Empieza tu prueba gratis de 30 días",
        "checkup": "Prueba el chequeo de presupuesto gratis",
        "mcp": "Conecta Claude, ChatGPT o Grok Bot",
        "answers": "Lee las preguntas y respuestas",
        "personal": "Ver Living Budget Personal",
        "business": "Ver Living Budget para Empresas",
        "cardNote": "Se requiere una tarjeta. Cancela cuando quieras.",
        "free": "Empieza gratis",
        "freeShort": "Gratis",
        "freeNote": "Sin tarjeta. Mejora tu plan cuando quieras."
      }
    },
    "home": {
      "title": "Living Budget: un presupuesto que se actualiza solo, con tu aprobación",
      "description": "Living Budget compara tu plan con lo que realmente gastas, propone la actualización con las cuentas a la vista y espera tu aprobación. Funciona en cualquier navegador, sin descargar nada. Patente pendiente.",
      "kicker": "Presupuestos para hogares y empresas",
      "h1": "Un presupuesto que se actualiza solo, con tu aprobación.",
      "lead": "Living Budget compara tu plan con lo que realmente pasó, propone la actualización con las cuentas exactas a la vista y espera a que la aceptes, la cambies o la dejes como está.",
      "webapp": "Living Budget es una aplicación web. Funciona en el navegador de cualquier teléfono u ordenador, sin descargar ni instalar nada.",
      "howTitle": "Cómo funciona Living Budget",
      "steps": [
        {
          "title": "Compara el plan con lo real",
          "body": "Cada mes, Living Budget compara lo que planeaste para cada categoría con lo que realmente gastaste o ingresaste."
        },
        {
          "title": "Los gastos fijos quedan bloqueados",
          "body": "El alquiler, los seguros, los préstamos y otras facturas fijas se pueden bloquear. Ninguna propuesta cambia una factura bloqueada."
        },
        {
          "title": "Propone la actualización con las cuentas",
          "body": "Cuando una categoría se desvía, Living Budget propone un nuevo importe y explica en palabras sencillas cómo llegó a él."
        },
        {
          "title": "Tú decides",
          "body": "Acepta la propuesta, escribe tu propio importe o recházala. Nada cambia hasta que tú lo apruebas."
        }
      ],
      "whoTitle": "Para hogares y para empresas",
      "personalCard": {
        "title": "Living Budget Personal",
        "body": "Para hogares. Mantén bloqueados el alquiler y otras facturas fijas, detecta cuándo se desvían la comida, la gasolina o los suministros, y revisa cada cambio propuesto antes de guardarlo. $4.99/mo o $48.00/yr."
      },
      "businessCard": {
        "title": "Living Budget para Empresas",
        "body": "Para empresas en marcha. Mantén bloqueados los gastos generales fijos y mantén el presupuesto al día cuando cambian las ventas, el combustible, los materiales y los costes. Planes para una sola entidad o para varias entidades."
      },
      "pricingTitle": "Precios sencillos, con 30 días de prueba gratis",
      "pricingLead": "Los hogares pueden empezar gratis, sin tarjeta. Todos los planes de pago empiezan con una prueba gratis de 30 días, que requiere una tarjeta. Cancela cuando quieras."
    },
    "personal": {
      "title": "Living Budget Personal: presupuestos del hogar que se actualizan con tu aprobación",
      "description": "Living Budget Personal es una aplicación web para presupuestos del hogar. Mantén bloqueado el alquiler, detecta desviaciones en la comida y revisa cada cambio antes de guardarlo. $4.99/mo o $48.00/yr. Patente pendiente.",
      "kicker": "Presupuesto personal",
      "h1": "Un presupuesto del hogar que se mantiene al día, con tu aprobación.",
      "lead": "Living Budget Personal observa lo que tu hogar realmente gasta, propone la actualización con las cuentas a la vista y espera tu decisión.",
      "pointsTitle": "Pensado para la vida real del hogar",
      "points": [
        {
          "title": "Facturas fijas bloqueadas",
          "body": "Bloquea el alquiler, los seguros y los préstamos para que se mantengan en su importe exacto cuando se actualiza el presupuesto."
        },
        {
          "title": "Detecta las desviaciones pronto",
          "body": "Compara lo planeado con lo real en comida, gasolina, restaurantes y otros gastos variables, y ve qué categorías se están desviando."
        },
        {
          "title": "Ahorra para facturas anuales",
          "body": "Añade metas de ahorro con un plan mensual para que los seguros semestrales, las matrículas o los regalos no te tomen por sorpresa."
        },
        {
          "title": "Historial de versiones con fecha",
          "body": "Cada cambio aceptado crea una nueva versión con fecha. Las versiones anteriores se guardan, y los meses pasados se comparan con la versión vigente en ese momento."
        },
        {
          "title": "Importa tus movimientos",
          "body": "Escribe tus movimientos a mano o importa archivos CSV, Excel, OFX, QFX o QIF con hasta 12 meses de historial. La sincronización automática con bancos y tarjetas llegará pronto."
        },
        {
          "title": "Comparte con quien quieras",
          "body": "Invita a tu pareja u otra persona con un rol. Un usuario de solo lectura puede ver el presupuesto, pero no cambiarlo."
        }
      ]
    },
    "business": {
      "title": "Living Budget para Empresas: presupuestos operativos que se actualizan con tu aprobación",
      "description": "Living Budget para Empresas ayuda a empresas en marcha a mantener bloqueados los gastos generales fijos y a comparar ventas y gastos con su contabilidad. Una entidad $29.00/mo, varias entidades $59.00/mo. Patente pendiente.",
      "kicker": "Presupuesto empresarial",
      "h1": "Un presupuesto operativo que sigue el ritmo de tu empresa, con tu aprobación.",
      "lead": "Living Budget para Empresas compara las ventas y los gastos generales con tu contabilidad, propone la actualización con las cuentas a la vista y espera tu decisión.",
      "pointsTitle": "Para empresas de una o varias entidades",
      "points": [
        {
          "title": "Gastos generales bloqueados",
          "body": "Bloquea el alquiler, los seguros y otros costes fijos para que ninguna propuesta los cambie."
        },
        {
          "title": "Chequeos con tu contabilidad",
          "body": "Carga tu contabilidad desde un estado de resultados por mes exportado de tu programa contable en CSV o Excel, con lo que va del año y el año anterior."
        },
        {
          "title": "Una sola entidad",
          "body": "Business Single Entity es para una empresa en marcha: $29.00/mo o $278.00/yr."
        },
        {
          "title": "Varias entidades o divisiones",
          "body": "Business Multi-Entity ofrece presupuestos separados por entidad o división, con una visión consolidada sin mezclar contabilidades: $59.00/mo o $566.00/yr."
        },
        {
          "title": "Acceso de solo lectura",
          "body": "Invita a socios o contables con el rol de solo lectura para que vean el presupuesto sin poder cambiarlo."
        },
        {
          "title": "Historial con fecha",
          "body": "Cada cambio aceptado crea una nueva versión con fecha, así puedes ver cómo cambió el plan durante el año."
        }
      ],
      "werksTitle": "Incluido gratis con Werks For You",
      "werks": "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      "werksNote": "Actualizar tu presupuesto en Living Budget nunca cambia un presupuesto de obra o cotización que ya enviaste."
    },
    "answers": {
      "title": "Preguntas y respuestas sobre presupuestos | Living Budget",
      "description": "Respuestas claras a 10 preguntas frecuentes sobre presupuestos: facturas bloqueadas, desviaciones, ingresos irregulares, pagos con tarjeta, varias entidades, importaciones CSV, conectores de IA y precios.",
      "kicker": "Preguntas y respuestas",
      "h1": "Preguntas frecuentes sobre presupuestos, respondidas con claridad.",
      "lead": "Diez respuestas breves para hogares y empresas. Cada una empieza con la respuesta directa.",
      "shortLabel": "Respuesta breve",
      "moreEnglish": "¿Quieres más? El centro de respuestas en inglés tiene 40 preguntas.",
      "faqs": [
        {
          "q": "¿Qué es una factura bloqueada?",
          "a": "Una factura bloqueada es un gasto fijo, como el alquiler, el seguro o la cuota de un préstamo, que se mantiene en su importe exacto cuando se actualiza el presupuesto. Living Budget nunca permite que una propuesta cambie una factura bloqueada, y rechaza cualquier reducción de categoría que deje sin cubrir tus facturas bloqueadas."
        },
        {
          "q": "¿Qué es la desviación del presupuesto y cómo la detecto pronto?",
          "a": "La desviación del presupuesto es la diferencia entre lo que planeaste gastar y lo que realmente gastaste. Por ejemplo, si planeaste $650.00 para comida y gastaste $742.50, esa categoría se desvió $92.50 por encima del plan. Compara lo planeado con lo real cada mes; si la misma diferencia se repite dos o tres meses seguidos, el plan probablemente necesita una actualización."
        },
        {
          "q": "¿Cómo hago un presupuesto con ingresos irregulares?",
          "a": "Haz el presupuesto a partir de un mes bajo, no de tu mejor mes. Cubre tus facturas bloqueadas y los gastos básicos con esa cantidad menor, y cuando llegue un buen mes, aparta lo extra para los meses flojos. Al final de cada mes, compara lo que entró con lo que planeaste."
        },
        {
          "q": "¿Cómo evito contar dos veces los pagos de la tarjeta de crédito?",
          "a": "Cuenta cada compra una sola vez, en la categoría donde la hiciste, y trata el pago de la cuenta corriente a la tarjeta como una transferencia, no como un gasto nuevo. Si compras $240.00 de comida con tarjeta y luego pagas $240.00 a la tarjeta, contar ambos haría parecer que gastaste $480.00."
        },
        {
          "q": "¿Cómo separo varias empresas o entidades sin mezclar las contabilidades?",
          "a": "Dale a cada entidad su propio presupuesto y mantén separados sus ingresos y gastos. Business Multi-Entity ofrece presupuestos separados por entidad o división, con una visión consolidada sin mezclar contabilidades. Registra el dinero que pasa de una entidad a otra como transferencia para no contarlo dos veces."
        },
        {
          "q": "¿Cómo reviso el presupuesto del mes siguiente sin reescribir el historial?",
          "a": "Guarda el cambio como una nueva versión que empieza ahora y deja los meses pasados ligados al presupuesto que estaba vigente entonces. En Living Budget, cada cambio aceptado crea una nueva versión con fecha, las versiones anteriores se guardan y los meses pasados siempre se comparan con la versión vigente en ese momento."
        },
        {
          "q": "¿Puedo importar un CSV o Living Budget se sincroniza con mi banco?",
          "a": "Puedes importar archivos CSV, Excel, OFX, QFX o QIF hoy mismo, o escribir los movimientos a mano. Descarga los movimientos desde la web de tu banco o tarjeta e impórtalos; pueden entrar hasta 12 meses de historial a la vez, e importar el mismo archivo dos veces no duplica nada. La sincronización automática con bancos y tarjetas llegará pronto."
        },
        {
          "q": "¿Tengo que descargar o instalar Living Budget?",
          "a": "No. Living Budget es una aplicación web que funciona en el navegador de cualquier teléfono u ordenador en livingbudget.com, sin descargar ni instalar nada. Si quieres un icono en la pantalla de inicio, tu navegador puede añadirlo, pero es opcional."
        },
        {
          "q": "¿Cómo conecto Living Budget a Claude, ChatGPT o Grok Bot?",
          "a": "Añade Living Budget como conector MCP con la dirección https://livingbudget.com/api/mcp, inicia sesión en Living Budget, elige el espacio de trabajo que quieres compartir y aprueba el acceso. Living Budget ofrece 13 herramientas MCP y usa OAuth 2.1 con PKCE. Un asistente puede pedir una decisión, pero solo tú puedes aceptar, cambiar o rechazar un cambio en Living Budget."
        },
        {
          "q": "¿Cuánto cuesta Living Budget y cómo funciona la prueba gratis de 30 días?",
          "a": "Personal cuesta $4.99/mo o $48.00/yr, Business Single Entity cuesta $29.00/mo o $278.00/yr, y Business Multi-Entity cuesta $59.00/mo o $566.00/yr. Los hogares pueden empezar gratis, sin tarjeta. Todos los planes de pago empiezan con una prueba gratis de 30 días, que requiere una tarjeta, y si cancelas antes de que termine la prueba no se te cobra nada."
        }
      ]
    },
    "pricing": {
      "personalName": "Personal",
      "businessName": "Business Single Entity",
      "multiName": "Business Multi-Entity",
      "or": "o",
      "month": "al mes",
      "year": "al año",
      "personalBullets": [
        "Registro manual e importación de CSV, Excel, OFX, QFX y QIF",
        "Sincronización automática con bancos y tarjetas (llegará pronto; 2 cuentas incluidas, +$1.00/mo o +$12.00/yr por cada cuenta adicional)",
        "Facturas bloqueadas e historial completo de versiones con fecha"
      ],
      "businessBullets": [
        "Importación de 12 meses de contabilidad o configuración guiada",
        "Chequeo continuo de ventas y gastos generales con tu contabilidad",
        "Facturas bloqueadas e historial completo de versiones con fecha"
      ],
      "multiBullets": [
        "Presupuestos separados por entidad o división",
        "Visión consolidada sin mezclar contabilidades",
        "Facturas bloqueadas e historial completo de versiones con fecha"
      ]
    }
  },
  "fr": {
    "name": "Français",
    "pending": "Brevet en attente",
    "ui": {
      "nav": {
        "personal": "Particuliers",
        "business": "Entreprises",
        "answers": "Questions",
        "signin": "Se connecter",
        "trial": "Essai gratuit de 30 jours",
        "trialShort": "Essai gratuit",
        "primary": "Principal"
      },
      "switchLabel": "Langue",
      "englishNote": "Certaines pages, comme l'inscription, l'outil gratuit et la configuration du connecteur IA, sont pour l'instant en anglais.",
      "how": "Comment ça marche",
      "pricing": "Tarifs",
      "footer": {
        "home": "Accueil",
        "personal": "Particuliers",
        "business": "Entreprises",
        "answers": "Questions et réponses",
        "tools": "Outils gratuits",
        "mcp": "Connecteur IA (MCP)",
        "signin": "Se connecter",
        "privacy": "Confidentialité",
        "terms": "Conditions"
      },
      "tagline": "Conçu pour la vie.",
      "cta": {
        "trial": "Commencez votre essai gratuit de 30 jours",
        "checkup": "Essayez le bilan budgétaire gratuit",
        "mcp": "Connectez Claude, ChatGPT ou Grok Bot",
        "answers": "Lire les questions et réponses",
        "personal": "Voir Living Budget Particuliers",
        "business": "Voir Living Budget Entreprises",
        "cardNote": "Une carte est requise. Annulez à tout moment.",
        "free": "Commencez gratuitement",
        "freeShort": "Gratuit",
        "freeNote": "Sans carte. Passez à une offre payante quand vous voulez."
      }
    },
    "home": {
      "title": "Living Budget : un budget qui se met à jour tout seul, avec votre accord",
      "description": "Living Budget compare votre plan à vos dépenses réelles, propose la mise à jour avec le calcul à l'appui et attend votre accord. Fonctionne dans tout navigateur, sans rien télécharger. Brevet en attente.",
      "kicker": "Budgets pour les foyers et les entreprises",
      "h1": "Un budget qui se met à jour tout seul, avec votre accord.",
      "lead": "Living Budget compare votre plan à ce qui s'est réellement passé, propose la mise à jour avec le calcul exact à l'appui et attend que vous l'acceptiez, la modifiiez ou la laissiez telle quelle.",
      "webapp": "Living Budget est une application web. Elle fonctionne dans le navigateur de tout téléphone ou ordinateur, sans rien télécharger ni installer.",
      "howTitle": "Comment fonctionne Living Budget",
      "steps": [
        {
          "title": "Compare le plan au réel",
          "body": "Chaque mois, Living Budget compare ce que vous aviez prévu pour chaque catégorie avec ce que vous avez réellement dépensé ou encaissé."
        },
        {
          "title": "Les charges fixes restent verrouillées",
          "body": "Le loyer, les assurances, les prêts et les autres charges fixes peuvent être verrouillés. Aucune proposition ne modifie une charge verrouillée."
        },
        {
          "title": "Propose la mise à jour avec le calcul",
          "body": "Quand une catégorie dérive, Living Budget propose un nouveau montant et explique en termes simples comment il a été obtenu."
        },
        {
          "title": "Vous décidez",
          "body": "Acceptez la proposition, saisissez votre propre montant ou refusez-la. Rien ne change tant que vous ne l'avez pas approuvé."
        }
      ],
      "whoTitle": "Pour les foyers et pour les entreprises",
      "personalCard": {
        "title": "Living Budget Particuliers",
        "body": "Pour les foyers. Gardez le loyer et les autres charges fixes verrouillés, repérez quand les courses, le carburant ou les factures dérivent, et vérifiez chaque changement proposé avant de l'enregistrer. $4.99/mo ou $48.00/yr."
      },
      "businessCard": {
        "title": "Living Budget Entreprises",
        "body": "Pour les entreprises en activité. Gardez les frais généraux fixes verrouillés et tenez le budget à jour quand les ventes, le carburant, les matériaux et les coûts évoluent. Formules pour une seule entité ou pour plusieurs entités."
      },
      "pricingTitle": "Des tarifs simples, avec 30 jours d'essai gratuit",
      "pricingLead": "Les ménages peuvent commencer gratuitement, sans carte. Chaque formule payante commence par un essai gratuit de 30 jours, qui nécessite une carte. Annulez à tout moment."
    },
    "personal": {
      "title": "Living Budget Particuliers : des budgets de foyer qui se mettent à jour avec votre accord",
      "description": "Living Budget Particuliers est une application web pour les budgets de foyer. Gardez le loyer verrouillé, repérez les dérives sur les courses et vérifiez chaque changement avant de l'enregistrer. $4.99/mo ou $48.00/yr. Brevet en attente.",
      "kicker": "Budget personnel",
      "h1": "Un budget de foyer qui reste à jour, avec votre accord.",
      "lead": "Living Budget Particuliers suit ce que votre foyer dépense réellement, propose la mise à jour avec le calcul à l'appui et attend votre décision.",
      "pointsTitle": "Pensé pour la vraie vie d'un foyer",
      "points": [
        {
          "title": "Charges fixes verrouillées",
          "body": "Verrouillez le loyer, les assurances et les prêts pour qu'ils gardent leur montant exact quand le budget est mis à jour."
        },
        {
          "title": "Repérez les dérives tôt",
          "body": "Comparez le prévu et le réel pour les courses, le carburant, les restaurants et les autres dépenses variables, et voyez quelles catégories dérivent."
        },
        {
          "title": "Épargnez pour les dépenses annuelles",
          "body": "Ajoutez des objectifs d'épargne avec un calendrier mensuel pour que l'assurance semestrielle, les frais de scolarité ou les cadeaux ne vous prennent pas au dépourvu."
        },
        {
          "title": "Historique des versions datées",
          "body": "Chaque changement accepté crée une nouvelle version datée. Les versions précédentes restent enregistrées, et les mois passés sont comparés à la version en vigueur à ce moment-là."
        },
        {
          "title": "Importez vos opérations",
          "body": "Saisissez vos opérations à la main ou importez des fichiers CSV, Excel, OFX, QFX ou QIF avec jusqu'à 12 mois d'historique. La synchronisation automatique des banques et des cartes arrive bientôt."
        },
        {
          "title": "Partagez avec qui vous voulez",
          "body": "Invitez votre conjoint ou une autre personne avec un rôle. Un lecteur peut voir le budget sans pouvoir le modifier."
        }
      ]
    },
    "business": {
      "title": "Living Budget Entreprises : des budgets d'exploitation qui se mettent à jour avec votre accord",
      "description": "Living Budget Entreprises aide les entreprises en activité à garder leurs frais généraux fixes verrouillés et à comparer ventes et dépenses avec leur comptabilité. Une entité $29.00/mo, plusieurs entités $59.00/mo. Brevet en attente.",
      "kicker": "Budget d'entreprise",
      "h1": "Un budget d'exploitation qui suit le rythme de votre entreprise, avec votre accord.",
      "lead": "Living Budget Entreprises compare les ventes et les frais généraux avec votre comptabilité, propose la mise à jour avec le calcul à l'appui et attend votre décision.",
      "pointsTitle": "Pour les entreprises à une ou plusieurs entités",
      "points": [
        {
          "title": "Frais généraux verrouillés",
          "body": "Verrouillez le loyer, les assurances et les autres coûts fixes pour qu'aucune proposition ne les modifie."
        },
        {
          "title": "Bilans avec votre comptabilité",
          "body": "Chargez votre comptabilité à partir d'un compte de résultat par mois exporté de votre logiciel comptable en CSV ou Excel, avec l'année en cours et l'année précédente."
        },
        {
          "title": "Une seule entité",
          "body": "Business Single Entity convient à une entreprise en activité : $29.00/mo ou $278.00/yr."
        },
        {
          "title": "Plusieurs entités ou divisions",
          "body": "Business Multi-Entity offre des budgets distincts par entité ou division, avec une vue consolidée sans mélanger les comptabilités : $59.00/mo ou $566.00/yr."
        },
        {
          "title": "Accès en lecture seule",
          "body": "Invitez des associés ou des comptables avec le rôle de lecteur pour qu'ils voient le budget sans pouvoir le modifier."
        },
        {
          "title": "Historique daté",
          "body": "Chaque changement accepté crée une nouvelle version datée, pour voir comment le plan a évolué au fil de l'année."
        }
      ],
      "werksTitle": "Inclus gratuitement avec Werks For You",
      "werks": "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      "werksNote": "Mettre à jour votre budget dans Living Budget ne modifie jamais un devis que vous avez déjà envoyé."
    },
    "answers": {
      "title": "Questions et réponses sur le budget | Living Budget",
      "description": "Des réponses claires à 10 questions fréquentes sur le budget : charges verrouillées, dérive budgétaire, revenus irréguliers, paiements par carte, plusieurs entités, imports CSV, connecteurs IA et tarifs.",
      "kicker": "Questions et réponses",
      "h1": "Les questions fréquentes sur le budget, avec des réponses claires.",
      "lead": "Dix réponses courtes pour les foyers et les entreprises. Chacune commence par la réponse directe.",
      "shortLabel": "Réponse courte",
      "moreEnglish": "Vous voulez aller plus loin ? Le centre de réponses en anglais compte 40 questions.",
      "faqs": [
        {
          "q": "Qu'est-ce qu'une charge verrouillée ?",
          "a": "Une charge verrouillée est un coût fixe, comme le loyer, une assurance ou une mensualité de prêt, qui garde son montant exact quand le budget est mis à jour. Living Budget ne laisse jamais une proposition modifier une charge verrouillée, et refuse toute baisse de catégorie qui ne couvrirait plus vos charges verrouillées."
        },
        {
          "q": "Qu'est-ce que la dérive budgétaire et comment la repérer tôt ?",
          "a": "La dérive budgétaire est l'écart entre ce que vous aviez prévu de dépenser et ce que vous avez réellement dépensé. Par exemple, si les courses étaient prévues à $650.00 et ont atteint $742.50, cette catégorie a dérivé de $92.50 au-dessus du plan. Comparez le prévu et le réel chaque mois ; si le même écart revient deux ou trois mois de suite, le plan doit sans doute être mis à jour."
        },
        {
          "q": "Comment faire un budget avec des revenus irréguliers ?",
          "a": "Construisez votre budget à partir d'un mois bas, pas de votre meilleur mois. Couvrez vos charges verrouillées et vos dépenses de base avec ce montant plus faible, et quand un bon mois arrive, mettez le surplus de côté pour les mois creux. À la fin de chaque mois, comparez ce qui est entré avec ce que vous aviez prévu."
        },
        {
          "q": "Comment éviter de compter deux fois les paiements de carte de crédit ?",
          "a": "Comptez chaque achat une seule fois, dans la catégorie où vous l'avez fait, et traitez le paiement du compte courant vers la carte comme un virement, pas comme une nouvelle dépense. Si vous achetez $240.00 de courses par carte puis payez $240.00 à la carte, compter les deux donnerait l'impression d'avoir dépensé $480.00."
        },
        {
          "q": "Comment séparer plusieurs entreprises ou entités sans mélanger les comptabilités ?",
          "a": "Donnez à chaque entité son propre budget et gardez ses revenus et ses coûts séparés. Business Multi-Entity offre des budgets distincts par entité ou division, avec une vue consolidée sans mélanger les comptabilités. Enregistrez l'argent transféré d'une entité à une autre comme un virement pour ne pas le compter deux fois."
        },
        {
          "q": "Comment réviser le budget du mois prochain sans réécrire l'historique ?",
          "a": "Enregistrez le changement comme une nouvelle version qui commence maintenant, et laissez les mois passés liés au budget en vigueur à ce moment-là. Dans Living Budget, chaque changement accepté crée une nouvelle version datée, les versions précédentes restent enregistrées, et les mois passés sont toujours comparés à la version en vigueur à ce moment-là."
        },
        {
          "q": "Puis-je importer un CSV, ou Living Budget se synchronise-t-il avec ma banque ?",
          "a": "Vous pouvez importer des fichiers CSV, Excel, OFX, QFX ou QIF dès aujourd'hui, ou saisir vos opérations à la main. Téléchargez vos opérations depuis le site de votre banque ou de votre carte et importez-les ; jusqu'à 12 mois d'historique peuvent être importés en une fois, et importer deux fois le même fichier ne crée aucun doublon. La synchronisation automatique des banques et des cartes arrive bientôt."
        },
        {
          "q": "Dois-je télécharger ou installer Living Budget ?",
          "a": "Non. Living Budget est une application web qui fonctionne dans le navigateur de tout téléphone ou ordinateur sur livingbudget.com, sans rien télécharger ni installer. Si vous voulez une icône sur votre écran d'accueil, votre navigateur peut l'ajouter, mais c'est facultatif."
        },
        {
          "q": "Comment connecter Living Budget à Claude, ChatGPT ou Grok Bot ?",
          "a": "Ajoutez Living Budget comme connecteur MCP avec l'adresse https://livingbudget.com/api/mcp, connectez-vous à Living Budget, choisissez l'espace de travail à partager et approuvez l'accès. Living Budget propose 13 outils MCP et utilise OAuth 2.1 avec PKCE. Un assistant peut demander une décision, mais vous seul pouvez accepter, modifier ou refuser un changement dans Living Budget."
        },
        {
          "q": "Combien coûte Living Budget et comment fonctionne l'essai gratuit de 30 jours ?",
          "a": "Particuliers coûte $4.99/mo ou $48.00/yr, Business Single Entity coûte $29.00/mo ou $278.00/yr, et Business Multi-Entity coûte $59.00/mo ou $566.00/yr. Les ménages peuvent commencer gratuitement, sans carte. Chaque formule payante commence par un essai gratuit de 30 jours, qui nécessite une carte, et si vous annulez avant la fin de l'essai, rien ne vous est facturé."
        }
      ]
    },
    "pricing": {
      "personalName": "Particuliers",
      "businessName": "Business Single Entity",
      "multiName": "Business Multi-Entity",
      "or": "ou",
      "month": "par mois",
      "year": "par an",
      "personalBullets": [
        "Saisie manuelle et imports CSV, Excel, OFX, QFX et QIF",
        "Synchronisation automatique des banques et des cartes (arrive bientôt ; 2 comptes inclus, +$1.00/mo ou +$12.00/yr par compte supplémentaire)",
        "Charges verrouillées et historique complet des versions datées"
      ],
      "businessBullets": [
        "Import de 12 mois de comptabilité ou configuration guidée",
        "Bilan continu des ventes et des frais généraux avec votre comptabilité",
        "Charges verrouillées et historique complet des versions datées"
      ],
      "multiBullets": [
        "Budgets distincts par entité ou division",
        "Vue consolidée sans mélanger les comptabilités",
        "Charges verrouillées et historique complet des versions datées"
      ]
    }
  },
  "de": {
    "name": "Deutsch",
    "pending": "Patent angemeldet",
    "ui": {
      "nav": {
        "personal": "Privat",
        "business": "Unternehmen",
        "answers": "Fragen",
        "signin": "Anmelden",
        "trial": "30 Tage kostenlos testen",
        "trialShort": "Kostenlos testen",
        "primary": "Hauptnavigation"
      },
      "switchLabel": "Sprache",
      "englishNote": "Einige Seiten, etwa die Registrierung, das kostenlose Tool und die Einrichtung des KI-Connectors, sind vorerst auf Englisch.",
      "how": "So funktioniert es",
      "pricing": "Preise",
      "footer": {
        "home": "Startseite",
        "personal": "Privat",
        "business": "Unternehmen",
        "answers": "Fragen und Antworten",
        "tools": "Kostenlose Tools",
        "mcp": "KI-Connector (MCP)",
        "signin": "Anmelden",
        "privacy": "Datenschutz",
        "terms": "Nutzungsbedingungen"
      },
      "tagline": "Fürs Leben gemacht.",
      "cta": {
        "trial": "30 Tage kostenlos testen",
        "checkup": "Kostenlosen Budget-Check ausprobieren",
        "mcp": "Claude, ChatGPT oder Grok Bot verbinden",
        "answers": "Fragen und Antworten lesen",
        "personal": "Living Budget für Privathaushalte ansehen",
        "business": "Living Budget für Unternehmen ansehen",
        "cardNote": "Eine Karte ist erforderlich. Jederzeit kündbar.",
        "free": "Kostenlos starten",
        "freeShort": "Kostenlos",
        "freeNote": "Keine Karte nötig. Sie können jederzeit upgraden."
      }
    },
    "home": {
      "title": "Living Budget: ein Budget, das sich selbst aktualisiert, mit deiner Zustimmung",
      "description": "Living Budget vergleicht deinen Plan mit deinen tatsächlichen Ausgaben, schlägt die Aktualisierung mit nachvollziehbarer Rechnung vor und wartet auf deine Zustimmung. Läuft in jedem Browser, ohne Download. Patent angemeldet.",
      "kicker": "Budgets für Haushalte und Unternehmen",
      "h1": "Ein Budget, das sich selbst aktualisiert, mit deiner Zustimmung.",
      "lead": "Living Budget vergleicht deinen Plan mit dem, was wirklich passiert ist, schlägt die Aktualisierung mit der genauen Rechnung vor und wartet, bis du sie annimmst, änderst oder alles so lässt, wie es ist.",
      "webapp": "Living Budget ist eine Web-App. Sie läuft im Browser jedes Smartphones oder Computers, ohne Download und ohne Installation.",
      "howTitle": "So funktioniert Living Budget",
      "steps": [
        {
          "title": "Plan und Wirklichkeit vergleichen",
          "body": "Jeden Monat vergleicht Living Budget, was du für jede Kategorie geplant hast, mit dem, was du tatsächlich ausgegeben oder eingenommen hast."
        },
        {
          "title": "Feste Kosten bleiben gesperrt",
          "body": "Miete, Versicherungen, Kredite und andere feste Kosten lassen sich sperren. Kein Vorschlag ändert eine gesperrte Kostenposition."
        },
        {
          "title": "Aktualisierung mit Rechnung vorschlagen",
          "body": "Wenn eine Kategorie abweicht, schlägt Living Budget einen neuen Betrag vor und erklärt in einfachen Worten, wie er zustande kommt."
        },
        {
          "title": "Du entscheidest",
          "body": "Nimm den Vorschlag an, gib deinen eigenen Betrag ein oder lehne ihn ab. Nichts ändert sich, bis du zustimmst."
        }
      ],
      "whoTitle": "Für Haushalte und für Unternehmen",
      "personalCard": {
        "title": "Living Budget für Privathaushalte",
        "body": "Für Haushalte. Halte Miete und andere feste Kosten gesperrt, erkenne, wenn Lebensmittel, Sprit oder Nebenkosten abweichen, und prüfe jede vorgeschlagene Änderung, bevor sie gespeichert wird. $4.99/mo oder $48.00/yr."
      },
      "businessCard": {
        "title": "Living Budget für Unternehmen",
        "body": "Für laufende Betriebe. Halte feste Gemeinkosten gesperrt und halte das Budget aktuell, wenn sich Umsatz, Kraftstoff, Material und Kosten ändern. Tarife für ein einzelnes Unternehmen oder für mehrere Unternehmen."
      },
      "pricingTitle": "Einfache Preise mit 30 Tagen kostenlosem Test",
      "pricingLead": "Haushalte können kostenlos und ohne Karte starten. Jeder kostenpflichtige Tarif beginnt mit 30 Tagen kostenlosem Test, für den eine Karte erforderlich ist. Jederzeit kündbar."
    },
    "personal": {
      "title": "Living Budget für Privathaushalte: Haushaltsbudgets, die sich mit deiner Zustimmung aktualisieren",
      "description": "Living Budget für Privathaushalte ist eine Web-App für Haushaltsbudgets. Halte die Miete gesperrt, erkenne Abweichungen bei Lebensmitteln und prüfe jede Änderung vor dem Speichern. $4.99/mo oder $48.00/yr. Patent angemeldet.",
      "kicker": "Privates Budget",
      "h1": "Ein Haushaltsbudget, das aktuell bleibt, mit deiner Zustimmung.",
      "lead": "Living Budget für Privathaushalte beobachtet, was dein Haushalt tatsächlich ausgibt, schlägt die Aktualisierung mit nachvollziehbarer Rechnung vor und wartet auf deine Entscheidung.",
      "pointsTitle": "Gemacht für den echten Haushaltsalltag",
      "points": [
        {
          "title": "Gesperrte feste Kosten",
          "body": "Sperre Miete, Versicherungen und Kredite, damit sie bei einer Budgetaktualisierung genau ihren Betrag behalten."
        },
        {
          "title": "Abweichungen früh erkennen",
          "body": "Vergleiche Plan und Ist bei Lebensmitteln, Sprit, Restaurantbesuchen und anderen variablen Ausgaben und sieh, welche Kategorien abweichen."
        },
        {
          "title": "Für jährliche Kosten sparen",
          "body": "Lege Sparziele mit einem Monatsplan an, damit halbjährliche Versicherungen, Schulkosten oder Geschenke dich nicht überraschen."
        },
        {
          "title": "Datierter Versionsverlauf",
          "body": "Jede angenommene Änderung erzeugt eine neue datierte Version. Frühere Versionen bleiben gespeichert, und vergangene Monate werden mit der damals gültigen Version verglichen."
        },
        {
          "title": "Umsätze importieren",
          "body": "Gib Umsätze von Hand ein oder importiere CSV-, Excel-, OFX-, QFX- oder QIF-Dateien mit bis zu 12 Monaten Verlauf. Die automatische Synchronisierung von Bankkonten und Karten kommt bald."
        },
        {
          "title": "Mit anderen teilen",
          "body": "Lade deine Partnerin, deinen Partner oder andere Personen mit einer Rolle ein. Wer nur Lesezugriff hat, sieht das Budget, kann es aber nicht ändern."
        }
      ]
    },
    "business": {
      "title": "Living Budget für Unternehmen: Betriebsbudgets, die sich mit deiner Zustimmung aktualisieren",
      "description": "Living Budget für Unternehmen hilft laufenden Betrieben, feste Gemeinkosten gesperrt zu halten und Umsatz und Kosten mit der Buchhaltung zu vergleichen. Ein Unternehmen $29.00/mo, mehrere Unternehmen $59.00/mo. Patent angemeldet.",
      "kicker": "Unternehmensbudget",
      "h1": "Ein Betriebsbudget, das mit deinem Unternehmen Schritt hält, mit deiner Zustimmung.",
      "lead": "Living Budget für Unternehmen vergleicht Umsatz und Gemeinkosten mit deiner Buchhaltung, schlägt die Aktualisierung mit nachvollziehbarer Rechnung vor und wartet auf deine Entscheidung.",
      "pointsTitle": "Für Betriebe mit einem oder mehreren Unternehmen",
      "points": [
        {
          "title": "Gesperrte Gemeinkosten",
          "body": "Sperre Miete, Versicherungen und andere feste Kosten, damit kein Vorschlag sie ändert."
        },
        {
          "title": "Abgleich mit deiner Buchhaltung",
          "body": "Lade deine Buchhaltung aus einer Gewinn- und Verlustrechnung nach Monaten, die du als CSV- oder Excel-Datei aus deiner Buchhaltungssoftware exportierst, mit dem bisherigen Jahr und dem Vorjahr."
        },
        {
          "title": "Ein einzelnes Unternehmen",
          "body": "Business Single Entity ist für einen laufenden Betrieb: $29.00/mo oder $278.00/yr."
        },
        {
          "title": "Mehrere Unternehmen oder Bereiche",
          "body": "Business Multi-Entity bietet eigene Budgets je Unternehmen oder Bereich, mit konsolidiertem Überblick, ohne Buchhaltungen zu vermischen: $59.00/mo oder $566.00/yr."
        },
        {
          "title": "Lesezugriff",
          "body": "Lade Partner oder Buchhaltung mit der Rolle für Lesezugriff ein, damit sie das Budget sehen, aber nicht ändern können."
        },
        {
          "title": "Datierter Verlauf",
          "body": "Jede angenommene Änderung erzeugt eine neue datierte Version, sodass du siehst, wie sich der Plan im Laufe des Jahres verändert hat."
        }
      ],
      "werksTitle": "Kostenlos enthalten in Werks For You",
      "werks": "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      "werksNote": "Eine Budgetaktualisierung in Living Budget ändert nie ein Angebot, das du bereits verschickt hast."
    },
    "answers": {
      "title": "Fragen und Antworten zum Budget | Living Budget",
      "description": "Klare Antworten auf 10 häufige Budgetfragen: gesperrte Kosten, Budgetabweichungen, unregelmäßiges Einkommen, Kartenzahlungen, mehrere Unternehmen, CSV-Importe, KI-Connectoren und Preise.",
      "kicker": "Fragen und Antworten",
      "h1": "Häufige Fragen zum Budget, klar beantwortet.",
      "lead": "Zehn kurze Antworten für Haushalte und Unternehmen. Jede beginnt mit der direkten Antwort.",
      "shortLabel": "Kurze Antwort",
      "moreEnglish": "Du möchtest mehr? Das englische Antwortcenter umfasst 40 Fragen.",
      "faqs": [
        {
          "q": "Was ist eine gesperrte Kostenposition?",
          "a": "Eine gesperrte Kostenposition ist ein fester Kostenpunkt wie Miete, Versicherung oder eine Kreditrate, der bei einer Budgetaktualisierung genau seinen Betrag behält. Living Budget lässt nie zu, dass ein Vorschlag eine gesperrte Kostenposition ändert, und lehnt jede Kürzung ab, die deine gesperrten Kosten nicht mehr decken würde."
        },
        {
          "q": "Was ist eine Budgetabweichung und wie erkenne ich sie früh?",
          "a": "Eine Budgetabweichung ist die Lücke zwischen dem, was du ausgeben wolltest, und dem, was du tatsächlich ausgegeben hast. Waren zum Beispiel $650.00 für Lebensmittel geplant und wurden $742.50 ausgegeben, liegt diese Kategorie $92.50 über dem Plan. Vergleiche jeden Monat Plan und Ist; tritt dieselbe Lücke zwei oder drei Monate hintereinander auf, braucht der Plan wahrscheinlich eine Aktualisierung."
        },
        {
          "q": "Wie plane ich ein Budget mit unregelmäßigem Einkommen?",
          "a": "Plane mit einem schwachen Monat, nicht mit deinem besten. Decke deine gesperrten Kosten und grundlegenden Ausgaben mit diesem niedrigeren Betrag, und lege in guten Monaten den Überschuss für die schwachen Monate zurück. Vergleiche am Monatsende, was hereingekommen ist, mit dem, was du geplant hast."
        },
        {
          "q": "Wie vermeide ich, Kreditkartenzahlungen doppelt zu zählen?",
          "a": "Zähle jeden Einkauf nur einmal, in der Kategorie, in der du ihn getätigt hast, und behandle die Zahlung vom Girokonto an die Karte als Umbuchung, nicht als neue Ausgabe. Wenn du für $240.00 Lebensmittel mit Karte kaufst und später $240.00 an die Karte zahlst, sähe es beim Zählen beider Beträge so aus, als hättest du $480.00 ausgegeben."
        },
        {
          "q": "Wie trenne ich mehrere Unternehmen, ohne die Buchhaltungen zu vermischen?",
          "a": "Gib jedem Unternehmen sein eigenes Budget und halte dessen Einnahmen und Kosten getrennt. Business Multi-Entity bietet eigene Budgets je Unternehmen oder Bereich, mit konsolidiertem Überblick, ohne Buchhaltungen zu vermischen. Erfasse Geld, das von einem Unternehmen zum anderen fließt, als Umbuchung, damit es nicht doppelt gezählt wird."
        },
        {
          "q": "Wie passe ich das Budget für den nächsten Monat an, ohne die Historie zu überschreiben?",
          "a": "Speichere die Änderung als neue Version, die ab jetzt gilt, und lass vergangene Monate mit dem damals gültigen Budget verknüpft. In Living Budget erzeugt jede angenommene Änderung eine neue datierte Version, frühere Versionen bleiben gespeichert, und vergangene Monate werden immer mit der damals gültigen Version verglichen."
        },
        {
          "q": "Kann ich eine CSV-Datei importieren, oder synchronisiert sich Living Budget automatisch mit meiner Bank?",
          "a": "Du kannst schon heute CSV-, Excel-, OFX-, QFX- oder QIF-Dateien importieren oder Umsätze von Hand eingeben. Lade deine Umsätze von der Website deiner Bank oder Karte herunter und importiere sie; bis zu 12 Monate Verlauf lassen sich auf einmal importieren, und ein zweiter Import derselben Datei erzeugt keine Duplikate. Die automatische Synchronisierung von Bankkonten und Karten kommt bald."
        },
        {
          "q": "Muss ich Living Budget herunterladen oder installieren?",
          "a": "Nein. Living Budget ist eine Web-App, die im Browser jedes Smartphones oder Computers unter livingbudget.com läuft, ohne Download und ohne Installation. Wenn du ein Symbol auf dem Startbildschirm möchtest, kann dein Browser es hinzufügen, aber das ist optional."
        },
        {
          "q": "Wie verbinde ich Living Budget mit Claude, ChatGPT oder Grok Bot?",
          "a": "Füge Living Budget als MCP-Connector mit der Adresse https://livingbudget.com/api/mcp hinzu, melde dich bei Living Budget an, wähle den Arbeitsbereich, den du teilen möchtest, und bestätige den Zugriff. Living Budget bietet 13 MCP-Tools und nutzt OAuth 2.1 mit PKCE. Ein Assistent kann um eine Entscheidung bitten, aber nur du kannst eine Änderung in Living Budget annehmen, bearbeiten oder ablehnen."
        },
        {
          "q": "Was kostet Living Budget und wie funktioniert der kostenlose 30-Tage-Test?",
          "a": "Privat kostet $4.99/mo oder $48.00/yr, Business Single Entity kostet $29.00/mo oder $278.00/yr, und Business Multi-Entity kostet $59.00/mo oder $566.00/yr. Haushalte können kostenlos und ohne Karte starten. Jeder kostenpflichtige Tarif beginnt mit 30 Tagen kostenlosem Test, für den eine Karte erforderlich ist, und wenn du vor Ende des Tests kündigst, wird dir nichts berechnet."
        }
      ]
    },
    "pricing": {
      "personalName": "Privat",
      "businessName": "Business Single Entity",
      "multiName": "Business Multi-Entity",
      "or": "oder",
      "month": "pro Monat",
      "year": "pro Jahr",
      "personalBullets": [
        "Manuelle Eingabe plus CSV-, Excel-, OFX-, QFX- und QIF-Importe",
        "Automatische Synchronisierung von Bankkonten und Karten (kommt bald; 2 Konten inklusive, +$1.00/mo oder +$12.00/yr je weiterem Konto)",
        "Gesperrte Kosten und vollständiger datierter Versionsverlauf"
      ],
      "businessBullets": [
        "Import von 12 Monaten Buchhaltung oder geführte Einrichtung",
        "Laufender Abgleich von Umsatz und Gemeinkosten mit deiner Buchhaltung",
        "Gesperrte Kosten und vollständiger datierter Versionsverlauf"
      ],
      "multiBullets": [
        "Eigene Budgets je Unternehmen oder Bereich",
        "Konsolidierter Überblick, ohne Buchhaltungen zu vermischen",
        "Gesperrte Kosten und vollständiger datierter Versionsverlauf"
      ]
    }
  },
  "pt": {
    "name": "Português",
    "pending": "Patente pendente",
    "ui": {
      "nav": {
        "personal": "Pessoal",
        "business": "Empresas",
        "answers": "Perguntas",
        "signin": "Entrar",
        "trial": "Teste grátis de 30 dias",
        "trialShort": "Teste grátis",
        "primary": "Principal"
      },
      "switchLabel": "Idioma",
      "englishNote": "Algumas páginas, como o cadastro, a ferramenta gratuita e a configuração do conector de IA, ainda estão em inglês.",
      "how": "Como funciona",
      "pricing": "Preços",
      "footer": {
        "home": "Início",
        "personal": "Pessoal",
        "business": "Empresas",
        "answers": "Perguntas e respostas",
        "tools": "Ferramentas grátis",
        "mcp": "Conector de IA (MCP)",
        "signin": "Entrar",
        "privacy": "Privacidade",
        "terms": "Termos"
      },
      "tagline": "Feito para a vida.",
      "cta": {
        "trial": "Comece seu teste grátis de 30 dias",
        "checkup": "Experimente a revisão de orçamento grátis",
        "mcp": "Conecte Claude, ChatGPT ou Grok Bot",
        "answers": "Leia as perguntas e respostas",
        "personal": "Ver Living Budget Pessoal",
        "business": "Ver Living Budget para Empresas",
        "cardNote": "É necessário um cartão. Cancele quando quiser.",
        "free": "Comece grátis",
        "freeShort": "Grátis",
        "freeNote": "Sem cartão. Mude para um plano pago quando quiser."
      }
    },
    "home": {
      "title": "Living Budget: um orçamento que se atualiza sozinho, com a sua aprovação",
      "description": "Living Budget compara seu plano com o que você realmente gasta, propõe a atualização com as contas à vista e espera a sua aprovação. Funciona em qualquer navegador, sem baixar nada. Patente pendente.",
      "kicker": "Orçamentos para famílias e empresas",
      "h1": "Um orçamento que se atualiza sozinho, com a sua aprovação.",
      "lead": "Living Budget compara seu plano com o que realmente aconteceu, propõe a atualização com as contas exatas à vista e espera você aceitar, alterar ou manter tudo como está.",
      "webapp": "Living Budget é um aplicativo web. Funciona no navegador de qualquer celular ou computador, sem baixar nem instalar nada.",
      "howTitle": "Como o Living Budget funciona",
      "steps": [
        {
          "title": "Compara o plano com o real",
          "body": "Todo mês, o Living Budget compara o que você planejou para cada categoria com o que você realmente gastou ou recebeu."
        },
        {
          "title": "As contas fixas ficam bloqueadas",
          "body": "Aluguel, seguros, financiamentos e outras contas fixas podem ser bloqueados. Nenhuma proposta altera uma conta bloqueada."
        },
        {
          "title": "Propõe a atualização com as contas",
          "body": "Quando uma categoria se desvia, o Living Budget propõe um novo valor e explica em palavras simples como chegou a ele."
        },
        {
          "title": "Você decide",
          "body": "Aceite a proposta, digite seu próprio valor ou recuse. Nada muda até você aprovar."
        }
      ],
      "whoTitle": "Para famílias e para empresas",
      "personalCard": {
        "title": "Living Budget Pessoal",
        "body": "Para famílias. Mantenha o aluguel e outras contas fixas bloqueados, perceba quando mercado, combustível ou contas se desviam e revise cada mudança proposta antes de salvar. $4.99/mo ou $48.00/yr."
      },
      "businessCard": {
        "title": "Living Budget para Empresas",
        "body": "Para empresas em atividade. Mantenha as despesas gerais fixas bloqueadas e mantenha o orçamento em dia quando vendas, combustível, materiais e custos mudam. Planos para uma única entidade ou para várias entidades."
      },
      "pricingTitle": "Preços simples, com 30 dias de teste grátis",
      "pricingLead": "As famílias podem começar grátis, sem cartão. Todo plano pago começa com um teste grátis de 30 dias, que exige um cartão. Cancele quando quiser."
    },
    "personal": {
      "title": "Living Budget Pessoal: orçamentos familiares que se atualizam com a sua aprovação",
      "description": "Living Budget Pessoal é um aplicativo web para orçamentos familiares. Mantenha o aluguel bloqueado, perceba desvios no mercado e revise cada mudança antes de salvar. $4.99/mo ou $48.00/yr. Patente pendente.",
      "kicker": "Orçamento pessoal",
      "h1": "Um orçamento familiar que se mantém atualizado, com a sua aprovação.",
      "lead": "Living Budget Pessoal acompanha o que sua família realmente gasta, propõe a atualização com as contas à vista e espera a sua decisão.",
      "pointsTitle": "Feito para a vida real da família",
      "points": [
        {
          "title": "Contas fixas bloqueadas",
          "body": "Bloqueie aluguel, seguros e financiamentos para que mantenham o valor exato quando o orçamento for atualizado."
        },
        {
          "title": "Perceba os desvios cedo",
          "body": "Compare o planejado com o real em mercado, combustível, restaurantes e outros gastos variáveis, e veja quais categorias estão se desviando."
        },
        {
          "title": "Poupe para contas anuais",
          "body": "Adicione metas de poupança com um cronograma mensal para que seguros semestrais, material escolar ou presentes não peguem você de surpresa."
        },
        {
          "title": "Histórico de versões com data",
          "body": "Cada mudança aceita cria uma nova versão com data. As versões anteriores ficam salvas, e os meses passados são comparados com a versão vigente na época."
        },
        {
          "title": "Importe suas transações",
          "body": "Digite suas transações manualmente ou importe arquivos CSV, Excel, OFX, QFX ou QIF com até 12 meses de histórico. A sincronização automática com bancos e cartões chega em breve."
        },
        {
          "title": "Compartilhe com quem quiser",
          "body": "Convide seu cônjuge ou outra pessoa com uma função. Quem tem acesso somente leitura pode ver o orçamento, mas não alterá-lo."
        }
      ]
    },
    "business": {
      "title": "Living Budget para Empresas: orçamentos operacionais que se atualizam com a sua aprovação",
      "description": "Living Budget para Empresas ajuda empresas em atividade a manter as despesas gerais fixas bloqueadas e a comparar vendas e custos com a contabilidade. Uma entidade $29.00/mo, várias entidades $59.00/mo. Patente pendente.",
      "kicker": "Orçamento empresarial",
      "h1": "Um orçamento operacional que acompanha o ritmo da sua empresa, com a sua aprovação.",
      "lead": "Living Budget para Empresas compara vendas e despesas gerais com a sua contabilidade, propõe a atualização com as contas à vista e espera a sua decisão.",
      "pointsTitle": "Para empresas com uma ou várias entidades",
      "points": [
        {
          "title": "Despesas gerais bloqueadas",
          "body": "Bloqueie aluguel, seguros e outros custos fixos para que nenhuma proposta os altere."
        },
        {
          "title": "Revisões com a sua contabilidade",
          "body": "Carregue sua contabilidade a partir de uma demonstração de resultados por mês exportada do seu software contábil em CSV ou Excel, com o ano atual até agora e o ano anterior."
        },
        {
          "title": "Uma única entidade",
          "body": "Business Single Entity é para uma empresa em atividade: $29.00/mo ou $278.00/yr."
        },
        {
          "title": "Várias entidades ou divisões",
          "body": "Business Multi-Entity oferece orçamentos separados por entidade ou divisão, com visão consolidada sem misturar contabilidades: $59.00/mo ou $566.00/yr."
        },
        {
          "title": "Acesso somente leitura",
          "body": "Convide sócios ou contadores com a função somente leitura para que vejam o orçamento sem poder alterá-lo."
        },
        {
          "title": "Histórico com data",
          "body": "Cada mudança aceita cria uma nova versão com data, para você ver como o plano mudou ao longo do ano."
        }
      ],
      "werksTitle": "Incluído grátis com o Werks For You",
      "werks": "Werks For You lets you run your whole business in one place: estimates, jobs, scheduling, invoicing, payments, payroll, and books. Built by an owner who runs one. Living Budget for Business is included free.",
      "werksNote": "Atualizar seu orçamento no Living Budget nunca altera um orçamento de serviço que você já enviou."
    },
    "answers": {
      "title": "Perguntas e respostas sobre orçamento | Living Budget",
      "description": "Respostas claras para 10 perguntas frequentes sobre orçamento: contas bloqueadas, desvios, renda irregular, pagamentos com cartão, várias entidades, importação de CSV, conectores de IA e preços.",
      "kicker": "Perguntas e respostas",
      "h1": "Perguntas frequentes sobre orçamento, respondidas com clareza.",
      "lead": "Dez respostas curtas para famílias e empresas. Cada uma começa com a resposta direta.",
      "shortLabel": "Resposta curta",
      "moreEnglish": "Quer mais? A central de respostas em inglês tem 40 perguntas.",
      "faqs": [
        {
          "q": "O que é uma conta bloqueada?",
          "a": "Uma conta bloqueada é um custo fixo, como aluguel, seguro ou parcela de financiamento, que mantém o valor exato quando o orçamento é atualizado. O Living Budget nunca permite que uma proposta altere uma conta bloqueada e recusa qualquer redução de categoria que deixaria suas contas bloqueadas sem cobertura."
        },
        {
          "q": "O que é o desvio do orçamento e como percebê-lo cedo?",
          "a": "O desvio do orçamento é a diferença entre o que você planejou gastar e o que realmente gastou. Por exemplo, se o mercado foi planejado em $650.00 e chegou a $742.50, essa categoria se desviou $92.50 acima do plano. Compare o planejado com o real todo mês; se a mesma diferença se repetir por dois ou três meses seguidos, o plano provavelmente precisa ser atualizado."
        },
        {
          "q": "Como faço um orçamento com renda irregular?",
          "a": "Monte o orçamento a partir de um mês fraco, não do seu melhor mês. Cubra suas contas bloqueadas e os gastos básicos com esse valor menor e, quando chegar um mês bom, guarde o extra para os meses fracos. No fim de cada mês, compare o que entrou com o que você planejou."
        },
        {
          "q": "Como evito contar duas vezes os pagamentos do cartão de crédito?",
          "a": "Conte cada compra uma única vez, na categoria em que ela foi feita, e trate o pagamento da conta corrente para o cartão como uma transferência, não como um gasto novo. Se você compra $240.00 de mercado no cartão e depois paga $240.00 ao cartão, contar os dois faria parecer que você gastou $480.00."
        },
        {
          "q": "Como separo várias empresas ou entidades sem misturar as contabilidades?",
          "a": "Dê a cada entidade seu próprio orçamento e mantenha separadas suas receitas e seus custos. O Business Multi-Entity oferece orçamentos separados por entidade ou divisão, com visão consolidada sem misturar contabilidades. Registre o dinheiro que passa de uma entidade para outra como transferência para não contá-lo duas vezes."
        },
        {
          "q": "Como reviso o orçamento do próximo mês sem reescrever o histórico?",
          "a": "Salve a mudança como uma nova versão que começa agora e deixe os meses passados ligados ao orçamento vigente na época. No Living Budget, cada mudança aceita cria uma nova versão com data, as versões anteriores ficam salvas e os meses passados são sempre comparados com a versão vigente na época."
        },
        {
          "q": "Posso importar um CSV ou o Living Budget sincroniza com meu banco?",
          "a": "Você pode importar arquivos CSV, Excel, OFX, QFX ou QIF hoje mesmo, ou digitar as transações manualmente. Baixe suas transações do site do banco ou do cartão e importe; até 12 meses de histórico podem entrar de uma vez, e importar o mesmo arquivo duas vezes não duplica nada. A sincronização automática com bancos e cartões chega em breve."
        },
        {
          "q": "Preciso baixar ou instalar o Living Budget?",
          "a": "Não. O Living Budget é um aplicativo web que funciona no navegador de qualquer celular ou computador em livingbudget.com, sem baixar nem instalar nada. Se quiser um ícone na tela inicial, seu navegador pode adicioná-lo, mas isso é opcional."
        },
        {
          "q": "Como conecto o Living Budget ao Claude, ChatGPT ou Grok Bot?",
          "a": "Adicione o Living Budget como conector MCP com o endereço https://livingbudget.com/api/mcp, entre no Living Budget, escolha o espaço de trabalho que quer compartilhar e aprove o acesso. O Living Budget oferece 13 ferramentas MCP e usa OAuth 2.1 com PKCE. Um assistente pode pedir uma decisão, mas só você pode aceitar, alterar ou recusar uma mudança no Living Budget."
        },
        {
          "q": "Quanto custa o Living Budget e como funciona o teste grátis de 30 dias?",
          "a": "O Pessoal custa $4.99/mo ou $48.00/yr, o Business Single Entity custa $29.00/mo ou $278.00/yr e o Business Multi-Entity custa $59.00/mo ou $566.00/yr. As famílias podem começar grátis, sem cartão. Todo plano pago começa com um teste grátis de 30 dias, que exige um cartão, e se você cancelar antes do fim do teste, nada será cobrado."
        }
      ]
    },
    "pricing": {
      "personalName": "Pessoal",
      "businessName": "Business Single Entity",
      "multiName": "Business Multi-Entity",
      "or": "ou",
      "month": "por mês",
      "year": "por ano",
      "personalBullets": [
        "Lançamento manual e importação de CSV, Excel, OFX, QFX e QIF",
        "Sincronização automática com bancos e cartões (chega em breve; 2 contas incluídas, +$1.00/mo ou +$12.00/yr por conta adicional)",
        "Contas bloqueadas e histórico completo de versões com data"
      ],
      "businessBullets": [
        "Importação de 12 meses de contabilidade ou configuração guiada",
        "Revisão contínua de vendas e despesas gerais com a sua contabilidade",
        "Contas bloqueadas e histórico completo de versões com data"
      ],
      "multiBullets": [
        "Orçamentos separados por entidade ou divisão",
        "Visão consolidada sem misturar contabilidades",
        "Contas bloqueadas e histórico completo de versões com data"
      ]
    }
  }
};

const SITE = "https://livingbudget.com";

/** Path of a page in a language. English pages live at the root. */
export function localePath(lang: Locale | "en", page: LocalePage): string {
  const tail = page === "home" ? "" : "/" + page;
  if (lang === "en") return tail || "/";
  return "/" + lang + tail;
}

export const localeUrl = (lang: Locale | "en", page: LocalePage) => SITE + localePath(lang, page);

/** canonical plus hreflang alternates (en, es, fr, de, pt, x-default) for one page. */
export function languageAlternates(lang: Locale | "en", page: LocalePage) {
  const languages: Record<string, string> = { en: localeUrl("en", page) };
  for (const l of LOCALES) languages[l] = localeUrl(l, page);
  languages["x-default"] = localeUrl("en", page);
  return { canonical: localeUrl(lang, page), languages };
}

export const LOCALE_PAGES: readonly LocalePage[] = ["home", "personal", "business", "answers"];
