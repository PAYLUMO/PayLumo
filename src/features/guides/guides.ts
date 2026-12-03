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
    slug: 'csg-crds',
    title: 'C’est quoi la CSG et la CRDS ?',
    summary: 'Deux prélèvements qui financent la protection sociale : leurs taux et pourquoi une partie n’est pas déductible.',
    sections: [
      { heading: 'À quoi elles servent', text: 'La CSG (contribution sociale généralisée) finance notamment l’assurance maladie, les prestations familiales et l’autonomie. La CRDS (contribution au remboursement de la dette sociale) sert à rembourser la dette de la Sécurité sociale.' },
      { heading: 'Combien', text: 'Sur le salaire : 9,2 % de CSG et 0,5 % de CRDS, calculés en général sur 98,25 % du brut (dans une limite de quatre plafonds annuels de la Sécurité sociale), plus certaines sommes comme la part patronale de mutuelle et de prévoyance.' },
      { heading: 'Déductible ou non', text: '6,8 % de CSG sont déductibles du revenu imposable. Les 2,4 % restants et la CRDS ne le sont pas : c’est pourquoi le net imposable est plus élevé que ce que vous touchez avant impôt.' },
    ],
  },
  {
    slug: 'net-social-net-imposable',
    title: 'Net social, net imposable, net à payer : quelle différence ?',
    summary: 'Trois « nets » sur le même bulletin, chacun avec son usage : impôts, prestations sociales et compte bancaire.',
    sections: [
      { heading: 'Net imposable', text: 'Le revenu retenu par les impôts. Son cumul annuel sert à votre déclaration de revenus.' },
      { heading: 'Net social', text: 'Affiché depuis juillet 2023, c’est le montant à déclarer à la CAF ou à la MSA pour le RSA et la prime d’activité (souvent déjà pré-rempli : vérifiez-le). D’autres prestations demandent un autre montant.' },
      { heading: 'Net à payer', text: 'Ce qui arrive sur votre compte, après le prélèvement à la source et les autres retenues (titres-restaurant, acompte…).' },
    ],
  },
  {
    slug: 'forfait-jours',
    title: 'Forfait jours : comment ça marche ?',
    summary: 'Le temps de travail compté en jours sur l’année plutôt qu’en heures.',
    sections: [
      { heading: 'Le principe', text: 'Le salarié travaille un nombre de jours par an au lieu d’un horaire hebdomadaire : 218 au maximum, sauf renonciation écrite à des jours de repos, payée avec majoration. Il faut un accord collectif qui l’autorise et une convention écrite signée par le salarié. Seuls les salariés autonomes dans leur temps de travail sont concernés.' },
      { heading: 'Heures supplémentaires', text: 'Le décompte des heures supplémentaires ne s’applique pas. Les repos quotidien et hebdomadaire restent obligatoires, et la charge de travail doit être suivie.' },
      { heading: 'Sur le bulletin', text: 'Le nombre de jours du forfait (par exemple 218) peut apparaître près du salaire : c’est un nombre de jours, pas un montant en euros.' },
    ],
  },
  {
    slug: 'prelevement-a-la-source',
    title: 'Prélèvement à la source : comment lire la ligne ?',
    summary: 'Le taux, la base et le montant de l’impôt retenu chaque mois.',
    sections: [
      { heading: 'Le calcul', text: 'Montant retenu = base du mois (en général le net imposable) × votre taux.' },
      { heading: 'D’où vient le taux', text: 'De l’administration fiscale, pas de votre employeur. Il peut être celui du foyer, individualisé (appliqué par défaut aux couples mariés ou pacsés depuis septembre 2025) ou « non personnalisé » (grille selon le seul montant). Il est en général actualisé chaque septembre.' },
      { heading: 'Le modifier', text: 'Dans votre espace sur impots.gouv.fr, rubrique « Gérer mon prélèvement à la source ».' },
    ],
  },
  {
    slug: 'retraite-complementaire',
    title: 'Retraite complémentaire Agirc-Arrco : à quoi sert cette ligne ?',
    summary: 'Tranche 1, tranche 2, CEG, CET : comprendre les lignes de retraite complémentaire.',
    sections: [
      { heading: 'Le principe', text: 'En plus de la retraite de base, vos cotisations Agirc-Arrco vous font acquérir des points, convertis en pension au départ.' },
      { heading: 'Les tranches', text: 'La tranche 1 porte sur le salaire jusqu’au plafond de la Sécurité sociale (4 005 € par mois en 2026), la tranche 2 sur la part au-dessus, jusqu’à huit plafonds.' },
      { heading: 'Les taux', text: 'Il existe des taux standard, mais certaines entreprises ou branches en appliquent légalement de plus élevés. Un taux différent n’est donc pas forcément une erreur.' },
    ],
  },
  {
    slug: 'heures-supplementaires',
    title: 'Heures supplémentaires : comment sont-elles payées ?',
    summary: 'Les majorations par défaut et ce qui peut les changer.',
    sections: [
      { heading: 'La règle par défaut', text: 'Au-delà de 35 heures par semaine : +25 % de la 36e à la 43e heure, +50 % ensuite.' },
      { heading: 'Ce qui peut changer', text: 'Un accord peut fixer un autre taux (au moins 10 %) ou prévoir un repos à la place du paiement.' },
      { heading: 'Impôt et cotisations', text: 'Elles ouvrent droit à une réduction de cotisations salariales et à une exonération d’impôt dans une limite annuelle.' },
    ],
  },
  {
    slug: 'treizieme-mois',
    title: 'Treizième mois : est-il obligatoire ?',
    summary: 'D’où il vient et comment il se calcule quand l’année est incomplète.',
    sections: [
      { heading: 'Pas imposé par la loi', text: 'Le Code du travail ne l’impose pas : il vient d’une convention collective, d’un accord, du contrat de travail ou d’un usage dans l’entreprise.' },
      { heading: 'Année incomplète', text: 'Il est souvent calculé au prorata, en jours calendaires, en déduisant les absences non payées. Mais la règle exacte (prorata, absences, ancienneté, présence au versement) dépend du texte qui le prévoit.' },
      { heading: 'Vérifier', text: 'Cherchez « treizième mois » dans votre convention, vos accords et votre contrat.' },
    ],
  },
];

export const guideBySlug = (slug: string | undefined) => GUIDES.find((g) => g.slug === slug);
