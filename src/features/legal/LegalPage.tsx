import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { OFFERS } from '@/features/offers/offers';
import { usePaymentNotice } from '@/features/offers/paymentNotice';
import { formatEuro } from '@shared/lib/money';
import { EDITOR } from './editor';

/**
 * Pages légales, à faire relire par un juriste avant d'ouvrir le paiement réel.
 * L'identité de l'éditeur se renseigne dans `editor.ts`.
 */

function Todo({ children }: { children: React.ReactNode }) {
  return (
    <mark className="rounded bg-amber-200 px-1 text-amber-950 dark:bg-amber-500/30 dark:text-amber-100">
      [À compléter : {children}]
    </mark>
  );
}

/** La valeur renseignée dans `editor.ts`, sinon la mention « à compléter ». */
function Field({ value, label }: { value: string | null; label: string }) {
  return value ? <>{value}</> : <Todo>{label}</Todo>;
}

const Name = () => <Field value={EDITOR.name} label="prénom et nom" />;
const Email = () => <Field value={EDITOR.email} label="e-mail de contact" />;

function LegalDoc({ title, children }: { title: string; children: React.ReactNode }) {
  const notice = usePaymentNotice();
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        to="/"
        className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline dark:text-brand-300"
      >
        <ArrowLeft size={15} /> Accueil
      </Link>
      <h1 className="mt-3 text-xl font-extrabold sm:text-2xl">{title}</h1>
      <p className="mt-1 text-xs text-muted">Dernière mise à jour : <Field value={EDITOR.updated} label="date de mise en ligne" />
      </p>
      {notice && <p className="mt-3 rounded-xl surface-2 p-3 text-xs text-muted">{notice}</p>}

      <nav className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-y border-[rgb(var(--border))] py-2 text-xs">
        <Link to="/mentions-legales" className="hover:underline">
          Mentions légales
        </Link>
        <Link to="/confidentialite" className="hover:underline">
          Confidentialité
        </Link>
        <Link to="/conditions" className="hover:underline">
          Conditions générales
        </Link>
      </nav>

      <div className="mt-5 space-y-3 text-sm leading-relaxed text-muted [&_a]:text-brand-700 [&_a]:underline dark:[&_a]:text-brand-300 [&_h2]:mb-1 [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[rgb(var(--text))] [&_h3]:mb-1 [&_h3]:mt-4 [&_h3]:font-semibold [&_h3]:text-[rgb(var(--text))] [&_li]:mt-1 [&_p]:mt-2 [&_strong]:text-[rgb(var(--text))] [&_ul]:list-disc [&_ul]:pl-5">
        {children}
      </div>
    </div>
  );
}

export function MentionsLegales() {
  return (
    <LegalDoc title="Mentions légales">
      <h2>Éditeur</h2>
      <p>
        PayLumo est édité par <strong><Name /></strong>, entrepreneur individuel (EI), sous le nom
        commercial {EDITOR.tradeName}.
      </p>
      <ul>
        <li>
          SIREN <Field value={EDITOR.siren} label="SIREN" />, SIRET du siège{' '}
          <Field value={EDITOR.siret} label="SIRET" />
        </li>
        <li>
          Immatriculation au Registre national des entreprises (RNE)
          {EDITOR.rcsCity ? ` et au RCS ${/^[AEIOUÉÈ]/i.test(EDITOR.rcsCity) ? "d’" : "de "}${EDITOR.rcsCity}` : ''}
        </li>
        <li>
          Adresse : <Field value={EDITOR.address} label="adresse de l’entreprise" />
        </li>
        <li>
          <Field value={EDITOR.vat} label="franchise en base ou numéro de TVA" />
        </li>
      </ul>

      <h2>Directeur de la publication</h2>
      <p>
        <Name />
      </p>

      <h2>Contact</h2>
      <p>
        Courriel : <Email />. Téléphone : <Field value={EDITOR.phone} label="téléphone" />.
      </p>

      <h2>Hébergement</h2>
      <p>
        Le site est hébergé par <strong>Vercel Inc.</strong>, 440 N Barranca Avenue #4133, Covina, CA
        91723, États-Unis, <a href="https://vercel.com">vercel.com</a>.
      </p>

      <h2>Propriété intellectuelle</h2>
      <p>
        La marque « PayLumo », son logo, l’interface, les textes explicatifs et le code source sont
        la propriété de l’éditeur ou font l’objet d’une licence. Toute reproduction ou réutilisation
        sans autorisation est interdite.
      </p>
      <p>
        Les barèmes, taux et seuils cités sont issus de sources publiques (Bulletin officiel de la
        Sécurité sociale, URSSAF, Agirc-Arrco) et n’engagent pas ces organismes.
      </p>

      <h2>Signalement de contenu illicite</h2>
      <p>
        Tout contenu manifestement illicite peut être signalé à l’adresse de contact indiquée
        ci-dessus (loi n° 2004-575 du 21 juin 2004 pour la confiance dans l’économie numérique).
      </p>
    </LegalDoc>
  );
}

export function Confidentialite() {
  return (
    <LegalDoc title="Politique de confidentialité">
      <p>
        Cette politique décrit comment PayLumo traite vos données personnelles lorsque vous
        analysez un bulletin de paie. Elle est établie conformément au Règlement général sur la
        protection des données (RGPD) et à la loi « Informatique et Libertés ».
      </p>

      <h2>Responsable du traitement</h2>
      <p>
        <Name />, entrepreneur individuel ({EDITOR.tradeName}),{' '}
        <Field value={EDITOR.address} label="adresse de l’entreprise" />. Contact pour toute question relative aux données : <Email />.
      </p>

      <h2>Données traitées</h2>
      <ul>
        <li>
          <strong>Le PDF de votre bulletin et son contenu</strong> : période, identité, employeur,
          emploi, statut, rémunération et cotisations. Un bulletin peut aussi laisser apparaître des
          informations sensibles (arrêt maladie, cotisation syndicale, situation familiale). En
          lançant l’analyse, vous demandez la lecture du document tel qu’il est.
        </li>
        <li>
          <strong>Numéro de sécurité sociale, adresse et IBAN</strong> : ils sont masqués dans votre
          navigateur avant l’envoi, quand ils sont repérés. Si le masquage ne peut pas être fait,
          rien n’est envoyé sans que vous le choisissiez.
        </li>
        <li>
          <strong>Le texte des documents complémentaires</strong> que vous joignez (convention
          collective, accord d’entreprise, autre document) : il est extrait dans votre navigateur et
          seul ce texte est envoyé, pas le fichier. N’y joignez pas de document à votre nom.
        </li>
        <li>
          <strong>Paiement</strong> : les données de carte sont saisies dans le formulaire de Stripe.
          PayLumo ne les voit pas et ne les enregistre pas ; il reçoit seulement la référence du
          paiement, son montant et son état. Stripe peut recueillir votre adresse e-mail et des
          informations sur votre appareil pour sécuriser le paiement.
        </li>
        <li>
          <strong>Données techniques</strong> : adresse IP, horodatage et informations de requête
          (journaux du serveur), pour la sécurité et la limitation des abus.
        </li>
      </ul>

      <p>
        Si vous écrivez au support, votre message et les pièces jointes servent uniquement à traiter
        votre demande, et sont supprimés au plus tard un an après sa clôture.
      </p>

      <h2>Finalités et bases légales</h2>
      <ul>
        <li>
          <strong>Lire et analyser votre bulletin</strong> : exécution du service que vous demandez
          (article 6.1.b du RGPD). Vous déclenchez vous-même chaque envoi.
        </li>
        <li>
          <strong>Encaisser le paiement et tenir la comptabilité</strong> : exécution du contrat
          (article 6.1.b) et obligations légales (article 6.1.c).
        </li>
        <li>
          <strong>Assurer la sécurité du service et prévenir les abus</strong> : intérêt légitime
          (article 6.1.f).
        </li>
      </ul>

      <h2>Destinataires et sous-traitants</h2>
      <ul>
        <li>
          <strong>Vercel Inc.</strong> (États-Unis) : hébergement du site et exécution du traitement.
        </li>
        <li>
          <strong>Anthropic, PBC</strong> (États-Unis) : le PDF et le texte des documents joints lui
          sont transmis pour être lus par son intelligence artificielle. Selon ses conditions pour
          l’API, ces contenus ne servent pas à entraîner ses modèles sans accord exprès et sont
          supprimés sous 30 jours. Ils peuvent être conservés plus longtemps (jusqu’à 2 ans) s’ils
          sont signalés comme contraires à ses règles d’usage, ou si la loi l’impose.
        </li>
        <li>
          <strong>Stripe Payments Europe, Limited</strong> (Irlande) : paiement par carte, selon{' '}
          <a href="https://stripe.com/fr/privacy">sa politique de confidentialité</a>.
        </li>
      </ul>
      <p>PayLumo ne vend pas de données et n’affiche pas de publicité.</p>

      <h2>Transferts hors Union européenne</h2>
      <p>
        Vercel et Anthropic sont établies aux États-Unis, et Stripe peut y transférer des données.
        Ces transferts sont encadrés par les clauses contractuelles types de la Commission européenne
        ou, le cas échéant, par le cadre « EU-US Data Privacy Framework ».
      </p>

      <h2>Durée de conservation</h2>
      <ul>
        <li>
          <strong>PayLumo n’enregistre pas le PDF de votre bulletin</strong> ni le texte des documents
          joints : ils sont traités en mémoire le temps de l’analyse. La conservation par Anthropic
          est indiquée ci-dessus.
        </li>
        <li>
          <strong>Le résultat de l’analyse</strong> est enregistré uniquement dans votre navigateur.
          Vous pouvez le supprimer à tout moment (Réglages, « Effacer toutes mes analyses »).
        </li>
        <li>
          <strong>Les journaux du serveur</strong> sont conservés par l’hébergeur au maximum un jour.
        </li>
        <li>
          <strong>Les pièces de paiement</strong> sont conservées 10 ans (obligations comptables).
        </li>
      </ul>

      <h2>Stockage sur votre appareil</h2>
      <p>
        PayLumo utilise le stockage local de votre navigateur pour le thème, vos réglages
        (convention, effectif, Alsace-Moselle), la référence d’un paiement en attente et l’historique
        de vos analyses. Aucun outil de mesure d’audience ni cookie publicitaire n’est utilisé.
        Lorsque vous ouvrez le paiement, Stripe dépose les traceurs nécessaires à la sécurité de la
        transaction et à la lutte contre la fraude.
      </p>

      <h2>Vos droits</h2>
      <p>
        Vous disposez d’un droit d’accès, de rectification, d’effacement, de limitation,
        d’opposition et de portabilité. Le résultat restant sur votre appareil, vous pouvez
        l’effacer vous-même. Pour toute autre demande : <Email />.
      </p>
      <p>
        Vous pouvez également introduire une réclamation auprès de la CNIL :{' '}
        <a href="https://www.cnil.fr">cnil.fr</a>.
      </p>

      <h2>Décision automatisée</h2>
      <p>
        L’analyse est purement indicative. Elle ne produit aucune décision ayant des effets
        juridiques à votre égard et ne remplace pas l’avis d’un professionnel.
      </p>

      <h2>Sécurité</h2>
      <p>Les échanges sont chiffrés (HTTPS).</p>

      <h2>Mineurs</h2>
      <p>Le service n’est pas destiné aux personnes de moins de 15 ans.</p>

      <h2>Modifications</h2>
      <p>Cette politique peut évoluer. La date de dernière mise à jour figure en haut de page.</p>
    </LegalDoc>
  );
}

export function Conditions() {
  return (
    <LegalDoc title="Conditions générales de vente et d’utilisation">
      <h2>Vendeur et objet</h2>
      <p>
        PayLumo est édité par <Name />, entrepreneur individuel (voir les{' '}
        <Link to="/mentions-legales">mentions légales</Link>). C’est un outil en ligne d’aide à la{' '}
        <strong>lecture</strong> et à la <strong>vérification indicative</strong> des bulletins de
        paie français, par comparaison avec le <strong>barème légal en vigueur à la date du
        bulletin</strong>. Les présentes conditions s’appliquent à tout achat et à toute utilisation
        du service.
      </p>

      <h2>Offres et prix</h2>
      <ul>
        <li>
          <strong>{OFFERS.essentiel.name}</strong>, {formatEuro(OFFERS.essentiel.price)} : l’analyse
          d’un bulletin.
        </li>
        <li>
          <strong>{OFFERS.complet.name}</strong>, {formatEuro(OFFERS.complet.price)} : l’analyse d’un
          bulletin et sa comparaison avec les documents que vous joignez.
        </li>
        <li>
          <strong>Passage au {OFFERS.complet.name}</strong> après une analyse {OFFERS.essentiel.name},{' '}
          {formatEuro(OFFERS.complet.price - OFFERS.essentiel.price)} : la comparaison du même bulletin
          avec les documents que vous joignez. Rien n’est débité si la comparaison n’aboutit pas.
        </li>
      </ul>
      <p>
        Les prix sont en euros. <Field value={EDITOR.vat} label="franchise en base ou numéro de TVA" />.
        Il n’y a ni
        abonnement ni compte à créer. Le calculateur, le comparateur et l’exemple d’analyse sont
        gratuits.
      </p>

      <h2>Commande et paiement</h2>
      <p>
        Vous choisissez une offre, importez votre bulletin, cochez la case d’accord puis payez par
        carte (Apple Pay et Google Pay compris) dans le formulaire sécurisé de Stripe. Le contrat est
        conclu à la validation du paiement. La somme est alors seulement{' '}
        <strong>réservée</strong> sur votre carte :
      </p>
      <ul>
        <li>elle est débitée quand l’analyse aboutit ;</li>
        <li>
          avec l’offre Complet, si aucune comparaison avec vos documents n’aboutit (ou si vous n’en
          joignez aucun), seuls {formatEuro(OFFERS.essentiel.price)} sont débités ;
        </li>
        <li>
          rien n’est débité si le bulletin ne peut pas être lu, ou si seule la lecture de secours,
          moins fiable, a pu être faite ;
        </li>
        <li>
          si le service est saturé ou momentanément en panne, la réservation reste disponible pour un
          nouvel essai. Non utilisée, elle expire automatiquement au bout d’environ 7 jours.
        </li>
      </ul>
      <p>
        L’analyse est fournie en ligne, en général en moins d’une minute, et jusqu’à quelques minutes
        avec de longs documents. Elle s’affiche à l’écran et reste enregistrée dans votre navigateur ;
        vous pouvez la télécharger en PDF.
      </p>

      <h2>Droit de rétractation</h2>
      <p>
        Vous disposez en principe de 14 jours pour vous rétracter d’un contrat conclu en ligne. Avant
        de payer, vous demandez expressément que l’analyse commence immédiatement et vous
        reconnaissez <strong>perdre ce droit une fois l’analyse entièrement réalisée</strong>{' '}
        (articles L221-25 et L221-28, 1°, du code de la consommation).
      </p>
      <p>
        Tant que l’analyse n’est pas réalisée, vous pouvez renoncer au contrat : avec le bouton «
        Renoncer au contrat ici » de la page d’analyse, qui annule la réservation, ou en écrivant à{' '}
        <Email />. Modèle que vous pouvez recopier :
      </p>
      <p className="rounded-xl surface-2 p-3">
        À <Name />, <Field value={EDITOR.address} label="adresse de l’entreprise" />, <Email /> : je
        vous notifie ma rétractation du contrat portant sur l’analyse PayLumo commandée le (date).
        Nom, adresse e-mail, date.
      </p>

      <h2>Remboursement, erreurs et support</h2>
      <p>
        <strong>Aucun remboursement</strong> n’est accordé, en raison des frais engagés par PayLumo
        pour chaque analyse.
      </p>
      <p>
        En cas d’erreur, contactez le support à <Email /> en joignant le rapport PDF de votre
        analyse et votre bulletin (numéro de sécurité sociale, adresse et IBAN masqués). Le support
        vérifie l’analyse et vous envoie la version corrigée.
      </p>
      <p>
        Ces règles s’appliquent sans préjudice des droits que la loi vous accorde, notamment la
        garantie légale de conformité des services numériques (articles L224-25-1 et suivants du
        code de la consommation).
      </p>

      <h2>Accès au service</h2>
      <p>
        L’achat est réservé aux personnes majeures, ou mineures autorisées par leur représentant
        légal. PayLumo peut limiter, suspendre ou refuser l’accès en cas d’usage abusif :
        automatisation, volume anormal de requêtes, tentative de contournement des limites ou de la
        sécurité.
      </p>

      <h2>Nature du service — avertissement important</h2>
      <p>
        L’analyse est fournie à titre <strong>purement informatif et pédagogique</strong>. Elle est
        établie automatiquement et&nbsp;:
      </p>
      <ul>
        <li>peut comporter des erreurs (mauvaise lecture du document, cas non couverts) ;</li>
        <li>
          compare vos taux et cotisations au <strong>barème légal en vigueur à la date du bulletin</strong> : votre{' '}
          <strong>convention collective</strong> peut être renseignée ou détectée pour situer
          l’analyse, mais elle ne modifie aucun de ces calculs — un écart signalé n’est pas
          nécessairement une erreur, il peut s’expliquer par votre convention collective, un{' '}
          <strong>accord d’entreprise</strong> ou votre situation individuelle ;
        </li>
        <li>
          si vous joignez le texte de votre convention collective et/ou de votre accord
          d’entreprise, une relecture <strong>par intelligence artificielle</strong> compare aussi
          le bulletin à ces textes. Il s’agit d’une <strong>interprétation</strong>, présentée à
          part de l’analyse de base : chaque point cite le texte, mais l’IA peut mal comprendre un
          article ou une ligne du bulletin ;
        </li>
      </ul>
      <p>
        Elle <strong>ne constitue pas un conseil</strong> juridique, comptable, fiscal ou social.
        Pour toute décision ou démarche, adressez-vous à votre gestionnaire de paie ou à un
        expert-comptable. L’éditeur ne peut être tenu responsable de l’usage fait de l’analyse ni
        des suites données auprès d’un employeur ou d’un tiers.
      </p>

      <h2>Vos engagements</h2>
      <ul>
        <li>
          n’importer que des bulletins dont vous êtes titulaire ou pour lesquels vous êtes
          autorisé(e) ;
        </li>
        <li>
          ne pas perturber le fonctionnement du service ni tenter d’en extraire les données de
          façon automatisée ;
        </li>
        <li>ne pas utiliser le service à des fins illicites.</li>
      </ul>

      <h2>Propriété intellectuelle</h2>
      <p>
        La marque, le logo, l’interface, les contenus explicatifs et le code de PayLumo sont
        protégés. Toute reproduction ou réutilisation non autorisée est interdite.
      </p>

      <h2>Disponibilité</h2>
      <p>
        Le service peut être interrompu pour maintenance, saturation ou panne d’un prestataire. Dans
        ce cas, aucune somme n’est débitée pour une analyse qui n’a pas été fournie.
      </p>

      <h2>Responsabilité</h2>
      <p>
        L’éditeur répond des dommages directs résultant d’une faute qui lui est imputable, dans les
        conditions du droit commun. Rien dans ces conditions ne restreint les droits que la loi
        accorde aux consommateurs.
      </p>

      <h2>PDF requis, pas un scan</h2>
      <p>
        PayLumo lit le texte contenu dans le PDF ; il ne lit pas les images. Utilisez un{' '}
        <strong>PDF natif</strong>, exporté depuis votre espace RH ou votre logiciel de paie. Une
        photo ou un scan est en principe refusé avant le paiement. Pour vérifier : ouvrez le fichier
        et faites <strong>Ctrl+F</strong> (⌘F sur Mac) ; si la recherche ne trouve aucun texte, il
        s’agit d’un scan.
      </p>

      <h2>Données personnelles</h2>
      <p>
        Le traitement de vos données est décrit dans la{' '}
        <Link to="/confidentialite">politique de confidentialité</Link>.
      </p>

      <h2>Réclamations</h2>
      <p>
        Adressez votre réclamation par écrit à <Email />.
      </p>

      <h2>Droit applicable</h2>
      <p>
        Les présentes conditions sont soumises au droit français. À défaut d’accord amiable, les
        tribunaux compétents sont ceux désignés par la loi.
      </p>
    </LegalDoc>
  );
}
