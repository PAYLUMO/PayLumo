/** Pages d'explication publiques (« C'est quoi la CSG ? »). Faits généraux, sans conseil. */

export interface Guide {
  slug: string;
  title: string;
  /** résumé affiché dans la liste et dans les résultats des moteurs de recherche. */
  summary: string;
  sections: { heading: string; text: string }[];
}

export const GUIDES: Guide[] = [
  {
    "slug": "csg-crds",
    "title": "C’est quoi la CSG et la CRDS ?",
    "summary": "Deux prélèvements retirés de votre salaire pour financer la protection sociale.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "Sur votre bulletin, une partie de votre salaire brut (le salaire avant tout prélèvement) est retirée. La CSG (contribution sociale généralisée) et la CRDS (contribution au remboursement de la dette sociale) en font partie."
      },
      {
        "heading": "À quoi sert cet argent ?",
        "text": "La CSG aide à payer notamment l’assurance maladie, les aides aux familles et l’aide aux personnes âgées ou handicapées. La CRDS sert à rembourser les dettes de la Sécurité sociale."
      },
      {
        "heading": "Combien me retire-t-on ?",
        "text": "La CSG est de 9,2 % et la CRDS de 0,5 %, soit 9,7 % au total. Ce pourcentage ne s’applique pas à tout votre brut, mais en général à 98,25 % de celui-ci (jusqu’à un salaire très élevé). Certaines sommes s’ajoutent, comme la part de mutuelle payée par l’employeur."
      },
      {
        "heading": "Exemple",
        "text": "Pour 2 000 € brut, sans autre somme ajoutée : on calcule sur 1 965 € (98,25 % de 2 000 €). 9,7 % de 1 965 € font environ 190,60 €."
      },
      {
        "heading": "Pourquoi plusieurs lignes ?",
        "text": "Une partie de la CSG (6,8 %) est « déductible » : vous ne payez pas d’impôt sur le revenu sur cet argent. Le reste (2,4 % de CSG et la CRDS) est « non déductible » : il est compté dans le revenu sur lequel on calcule votre impôt, même si vous ne le touchez pas."
      }
    ]
  },
  {
    "slug": "net-social-net-imposable",
    "title": "Net social, net imposable, net à payer : quelle différence ?",
    "summary": "Trois montants « nets » sur le même bulletin, et chacun sert à une chose différente.",
    "sections": [
      {
        "heading": "Brut et net, d’abord",
        "text": "Le brut est votre salaire avant les prélèvements. Le net est ce qu’il en reste après. Il existe plusieurs « nets » parce que les impôts, la CAF et votre banque ne comptent pas la même chose."
      },
      {
        "heading": "Net à payer : ce que vous recevez",
        "text": "C’est la somme virée sur votre compte. C’est le montant à regarder pour votre budget."
      },
      {
        "heading": "Exemple",
        "text": "Net avant impôt : 1 560 €. Impôt retiré : 78 €. Titres-restaurant retirés : 50 €. Net à payer : 1 560 − 78 − 50 = 1 432 €."
      },
      {
        "heading": "Net imposable : pour les impôts",
        "text": "C’est le montant sur lequel on calcule l’impôt sur le revenu. Il est souvent un peu plus élevé que ce que vous recevez. Regardez le total de l’année sur le bulletin de décembre au moment de votre déclaration."
      },
      {
        "heading": "Net social : pour le RSA et la prime d’activité",
        "text": "Si vous demandez le RSA ou la prime d’activité, c’est ce montant que la CAF ou la MSA (la caisse du monde agricole) utilise. Il est souvent déjà rempli dans votre déclaration : comparez-le avec vos bulletins. Pour d’autres aides, on peut vous demander un autre montant."
      }
    ]
  },
  {
    "slug": "forfait-jours",
    "title": "Forfait jours : comment ça marche ?",
    "summary": "Votre temps de travail est compté en jours dans l’année, et non en heures.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "Beaucoup de salariés travaillent 35 heures par semaine. Au forfait jours, on ne compte plus les heures : on compte le nombre de jours travaillés dans l’année."
      },
      {
        "heading": "Combien de jours ?",
        "text": "Au maximum 218 jours par an. Vous pouvez accepter par écrit de renoncer à des jours de repos : ces jours en plus sont alors payés avec un supplément."
      },
      {
        "heading": "Qui peut être concerné ?",
        "text": "Seulement les salariés qui organisent eux-mêmes leur emploi du temps. Il faut deux choses : un accord collectif (négocié dans l’entreprise ou la branche) qui le permet, et un document écrit que vous signez."
      },
      {
        "heading": "Ai-je des heures supplémentaires ?",
        "text": "Non, elles ne sont pas décomptées. Mais vous gardez le droit au repos chaque jour et chaque semaine, et votre employeur doit surveiller que votre charge de travail reste raisonnable."
      },
      {
        "heading": "Sur mon bulletin",
        "text": "Vous pouvez voir « Forfait jours : 218 ». C’est un nombre de jours, pas 218 euros."
      }
    ]
  },
  {
    "slug": "prelevement-a-la-source",
    "title": "Prélèvement à la source : comment lire la ligne ?",
    "summary": "C’est votre impôt sur le revenu, retiré chaque mois directement sur votre salaire.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "Au lieu de payer votre impôt plus tard, une petite partie est retirée chaque mois. Votre employeur l’envoie aux impôts."
      },
      {
        "heading": "Lire la ligne",
        "text": "La « base » est le montant sur lequel on calcule, en général votre net imposable. Le « taux » est un pourcentage. Le « montant » est ce qui est retiré : base × taux."
      },
      {
        "heading": "Exemple",
        "text": "Base 1 800 € et taux 5 % : 1 800 × 5 % = 90 € retirés ce mois-ci."
      },
      {
        "heading": "Qui choisit le taux ?",
        "text": "Les impôts, pas votre employeur. Pour un couple marié ou pacsé, chacun a par défaut son propre taux selon ses revenus ; le couple peut préférer un taux commun. Vous pouvez aussi demander que votre employeur n’ait qu’un taux « neutre », basé seulement sur votre salaire. Le taux est en général mis à jour en septembre."
      },
      {
        "heading": "Ma situation a changé",
        "text": "Allez sur impots.gouv.fr, dans votre espace personnel, puis « Gérer mon prélèvement à la source »."
      }
    ]
  },
  {
    "slug": "retraite-complementaire",
    "title": "Retraite complémentaire Agirc-Arrco : à quoi sert cette ligne ?",
    "summary": "Une deuxième retraite, qui s’ajoute à celle de la Sécurité sociale.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "Dans le privé, vous préparez deux retraites : celle « de base » (Sécurité sociale) et une « complémentaire » (Agirc-Arrco). Les deux apparaissent sur votre bulletin."
      },
      {
        "heading": "Que deviennent mes cotisations ?",
        "text": "Elles vous donnent des points. À la retraite, vos points sont transformés en une somme versée chaque mois."
      },
      {
        "heading": "Tranche 1 et tranche 2",
        "text": "Le salaire est découpé en parts. La tranche 1 va jusqu’à 4 005 € par mois en 2026 et 4 075 € en 2027 (le « plafond de la Sécurité sociale »). La tranche 2 est ce qui dépasse, avec une limite à huit fois ce plafond."
      },
      {
        "heading": "Exemple",
        "text": "Pour 5 000 € brut par mois en 2027 : 4 075 € sont en tranche 1 et 925 € en tranche 2. Sous 4 075 €, vous n’avez en général pas de tranche 2."
      },
      {
        "heading": "Et CEG, CET ?",
        "text": "Ce sont des contributions d’équilibre : elles aident à financer le système. La CEG concerne tout le monde ; la CET concerne les salaires qui dépassent le plafond."
      },
      {
        "heading": "Mon taux est différent",
        "text": "Certaines entreprises ou certains métiers appliquent légalement un taux plus élevé. Ce n’est donc pas forcément une erreur : votre service paie peut vous l’expliquer."
      }
    ]
  },
  {
    "slug": "heures-supplementaires",
    "title": "Heures supplémentaires : comment sont-elles payées ?",
    "summary": "Les heures faites au-delà de 35 heures par semaine sont en principe payées plus cher.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "La durée légale est de 35 heures par semaine. Chaque heure en plus demandée par l’employeur est une heure supplémentaire."
      },
      {
        "heading": "Combien en plus ?",
        "text": "Si aucun accord ne dit autre chose : 25 % de plus de la 36e à la 43e heure, puis 50 % de plus à partir de la 44e."
      },
      {
        "heading": "Exemple",
        "text": "Vous gagnez 12 € brut de l’heure et travaillez 39 heures une semaine. Vous avez 4 heures supplémentaires, payées 15 € chacune (12 € + 25 %), soit 60 € brut."
      },
      {
        "heading": "Ce qui peut changer",
        "text": "Un accord peut prévoir un autre supplément (au moins 10 %) ou remplacer le paiement par du repos. Au forfait jours, ces règles ne s’appliquent pas."
      },
      {
        "heading": "Cotisations et impôt",
        "text": "Les heures supplémentaires bénéficient d’une réduction de cotisations et ne sont pas imposées jusqu’à une limite annuelle."
      }
    ]
  },
  {
    "slug": "treizieme-mois",
    "title": "Treizième mois : est-il obligatoire ?",
    "summary": "Une prime en plus des douze salaires de l’année, mais pas pour tout le monde.",
    "sections": [
      {
        "heading": "En deux mots",
        "text": "C’est une prime, souvent égale à un mois de salaire et souvent versée en fin d’année."
      },
      {
        "heading": "Y ai-je droit ?",
        "text": "La loi ne l’impose pas. Vous y avez droit si votre convention collective, un accord, votre contrat ou une habitude établie dans l’entreprise le prévoit."
      },
      {
        "heading": "Et si je n’ai pas fait toute l’année ?",
        "text": "Si le texte prévoit un « prorata », vous touchez une part. Il est souvent calculé en jours calendaires (tous les jours du calendrier, week-ends compris), en retirant les absences non payées. La règle exacte dépend du texte."
      },
      {
        "heading": "Exemple",
        "text": "Prime de 2 000 € et arrivée le 1er juillet 2026, sans absence : 184 jours sur 365, soit environ 1 008 € brut, avec cette méthode."
      },
      {
        "heading": "Où vérifier ?",
        "text": "Cherchez « treizième mois » ou « prime annuelle » dans votre contrat, vos accords et votre convention. Notez aussi les conditions : ancienneté ou présence à la date du versement."
      }
    ]
  }
];

export const guideBySlug = (slug: string | undefined) => GUIDES.find((g) => g.slug === slug);
