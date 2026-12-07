/**
 * The block reference in French: what each block does. Block names stay as the editor draws
 * them, in English. `blockReference.test.ts` checks there is one entry per block.
 */
export const BLOCK_DESCRIPTIONS_FR: Record<string, string> = {
  // Interactions
  slash_command:
    "Une commande slash que les membres tapent sur votre serveur. Limitez « who can run » pour la cacher par défaut à ceux qui ne sont pas modérateurs.",
  slash_subcommand:
    "Une sous-commande slash : laissez le groupe vide pour /commande sous-commande, ou renseignez-le pour /commande groupe sous-commande.",
  user_command:
    "Apparaît au clic droit sur un utilisateur → Applications. Utilisez {target}, {target.id} ou {target.name}.",
  message_command:
    "Apparaît au clic droit sur un message → Applications. Utilisez {target.id}, {target.content}, {target.author} ou {target.author.id}.",
  button_click: "S'exécute quand quelqu'un clique sur un bouton avec cet ID.",
  select_menu_trigger:
    "S'exécute quand quelqu'un choisit une option, un membre, un rôle ou un salon dans un menu déroulant avec cet ID. Utilisez {selected} ou le bloc « selected value ».",
  modal_submit:
    "S'exécute quand quelqu'un envoie un formulaire ouvert avec « open modal ». Lisez les champs avec {modal.ID}.",

  // Gateway Events
  member_join: "S'exécute quand quelqu'un rejoint un serveur. Nécessite l'intent Server Members.",
  member_leave: "S'exécute quand quelqu'un quitte un serveur. Nécessite l'intent Server Members.",
  member_update:
    "S'exécute quand les rôles ou le pseudo d'un membre changent. Nécessite l'intent Server Members.",
  member_ban:
    "S'exécute quand un utilisateur est banni d'un serveur. Utilisez {user} et {user.id}.",
  member_unban:
    "S'exécute quand un utilisateur est débanni d'un serveur. Utilisez {user} et {user.id}.",
  message_contains:
    "S'exécute quand un message contient ce texte. Nécessite l'intent Message Content.",
  message_create:
    "S'exécute pour chaque message non envoyé par un bot. Nécessite l'intent Message Content.",
  message_edit:
    "S'exécute quand un message est modifié. Nécessite l'intent Message Content. Utilisez {message.content} et {channel}.",
  message_delete:
    "S'exécute quand un message est supprimé dans un salon. Utilisez {message.id} et {channel}.",
  reaction_add:
    "S'exécute quand quelqu'un réagit à un message. Laissez l'emoji ou l'ID du message vide pour accepter n'importe lequel. Utilisez {emoji} et {message.id}.",
  reaction_remove:
    "S'exécute quand quelqu'un retire une réaction. Laissez l'emoji ou l'ID du message vide pour accepter n'importe lequel. Utilisez {emoji} et {message.id}.",
  thread_create:
    "S'exécute quand un fil ou un post de forum est créé. Utilisez {thread.name} et {channel}.",
  channel_create:
    "S'exécute quand un salon est créé sur le serveur. Utilisez {channel}, {channel.id} et {channel.name}.",
  channel_update:
    "S'exécute quand les informations ou permissions d'un salon changent. Utilisez {channel}, {channel.id} et {channel.name}.",
  channel_delete:
    "S'exécute quand un salon est supprimé du serveur. Utilisez {channel.name} et {channel.id}.",
  role_create:
    "S'exécute quand un rôle est créé sur le serveur. Utilisez {role}, {role.id} et {role.name}.",
  role_update:
    "S'exécute quand les informations ou permissions d'un rôle changent. Utilisez {role}, {role.id} et {role.name}.",
  role_delete: "S'exécute quand un rôle est supprimé du serveur. Utilisez {role.id}.",
  invite_create:
    "S'exécute quand un lien d'invitation est créé. Utilisez {invite.code}, {user} et {channel}.",
  invite_delete:
    "S'exécute quand un lien d'invitation expire ou est révoqué. Utilisez {invite.code} et {channel}.",
  guild_scheduled_event:
    "S'exécute quand un événement programmé du serveur change. Utilisez {event.id}, {event.name} et {event.description} ; les événements d'inscription fournissent aussi {user}.",
  audit_log_entry_create:
    "S'exécute quand Discord ajoute une entrée au journal d'audit du serveur (permission View Audit Log nécessaire). Utilisez {audit.action}, {audit.target_id}, {audit.reason} et {user}.",
  stage_instance_event:
    "S'exécute quand une conférence Stage démarre, change de sujet ou se termine. Utilisez {stage.topic}, {channel} et {channel.id}.",
  webhooks_update:
    "S'exécute quand des webhooks d'un salon sont créés, modifiés ou supprimés. Utilisez {channel} et {channel.id}.",
  guild_expressions_update:
    "S'exécute quand les emojis ou stickers personnalisés changent. Utilisez {expression.count}.",
  automod_execution:
    "S'exécute quand l'AutoMod de Discord bloque ou signale un contenu. Laissez l'ID de règle vide pour toutes les règles. Utilisez {automod.keyword}, {automod.rule_id} et {user}.",
  poll_vote_add:
    "S'exécute quand un membre vote à un sondage. Utilisez {user}, {poll.answer_id} et {message.id}.",
  poll_vote_remove:
    "S'exécute quand un membre retire son vote d'un sondage. Utilisez {user}, {poll.answer_id} et {message.id}.",
  voice_state_update:
    "S'exécute quand un membre rejoint, quitte ou change de salon vocal. Utilisez {user} et {channel}.",
  schedule:
    "S'exécute automatiquement à intervalle fixe tant que le bot est en ligne (de 1 minute à 30 jours).",

  // Interactions · Options
  command_option:
    "Utilisez sa valeur dans les messages avec {option.NAME}. Ajoutez des choix fixes ou des suggestions d'autocomplétion séparées par des virgules. Les bornes s'appliquent aux options nombre et texte ; les filtres de salon et de pièce jointe se séparent par des virgules (par exemple text,forum ou image,.pdf).",
  command_option_choice:
    "Un choix fixe proposé aux utilisateurs pour une option texte, nombre entier ou décimal.",

  // Logic & State
  logic_if_only: "Condition compacte : exécute les actions seulement si la condition est vraie.",
  logic_if: "Exécute la première branche si la condition est vraie, la seconde sinon.",
  logic_if_elseif:
    "Vérifie deux conditions l'une après l'autre, avec une branche « sinon » en dernier recours.",
  logic_compare:
    "Les nombres se comparent comme des nombres, tout le reste comme du texte. « Contains » ignore la casse.",
  logic_operation:
    "« And » est vrai quand les deux conditions le sont ; « or » quand au moins une l'est.",
  logic_not: "Vrai quand la condition est fausse, et faux quand elle est vraie.",
  logic_ternary:
    "Condition en ligne qui renvoie l'une de deux valeurs selon qu'elle est vraie ou non.",
  logic_is_empty: "Vrai quand le texte ne contient aucun caractère visible.",
  logic_var_exists: "Vérifie si une variable locale, de membre ou de serveur a reçu une valeur.",
  logic_list_contains:
    "Vérifie si une liste délimitée contient l'élément donné, espaces autour des éléments ignorés.",
  has_role: "Indique si le membre à l'origine de l'exécution a ce rôle.",
  has_permission:
    "Vrai quand le membre qui lance une commande, un bouton, un menu ou un formulaire a cette permission Discord (ou Administrateur).",
  logic_boolean: "Une condition toujours vraie, ou toujours fausse.",

  // Values
  value_text: "Du texte.",
  value_number: "Un nombre entier.",
  value_option:
    "La valeur donnée à cette option de commande slash, vide si elle n'a pas été remplie.",
  value_selected:
    "La ou les valeurs, ou les ID, choisis dans le menu déroulant qui a déclenché l'exécution.",
  value_modal_field: "Le texte envoyé dans le champ de formulaire avec cet ID.",
  value_target:
    "Des informations sur l'utilisateur ou le message ciblé par le clic droit, dans une commande de menu contextuel.",
  value_random: "Un nombre entier entre les deux, bornes comprises.",
  value_math: "Nombres entiers uniquement : la division ignore le reste.",
  value_text_op:
    "Mesure la longueur d'un texte (en caractères), change sa casse ou retire les espaces autour.",
  value_text_replace: "Remplace chaque occurrence d'un morceau de texte par une autre valeur.",
  value_random_choice:
    "Choisit au hasard un élément d'une liste séparée par des virgules (de 1 à 50 éléments).",
  value_concat: "Met deux valeurs bout à bout, comme du texte (jusqu'à 2 000 caractères).",
  value_coalesce: "Renvoie la première valeur si elle n'est pas vide, la valeur de repli sinon.",
  value_discord_timestamp:
    "Construit une balise Discord <t:UNIX:style>, affichée dans la langue de chacun, décalée en secondes depuis le moment de l'événement.",
  value_list_length: "Compte les éléments non vides d'une liste délimitée.",
  value_list_get:
    "Renvoie l'élément à la position donnée d'une liste délimitée, à partir de 1 (texte vide hors limites).",
  value_list_append:
    "Ajoute un élément à une liste délimitée (en ignorant les doublons quand « unique » est coché).",
  value_list_remove: "Retire les éléments correspondants d'une liste délimitée.",

  // Variables
  variable_change: "Ajoute un nombre à la variable, qui part de 0.",
  variable_set: "Les variables de membre et de serveur sont gardées d'une exécution à l'autre.",
  variable_get:
    "La valeur d'une variable. Les variables de membre et de serveur sont gardées d'une exécution à l'autre.",

  // API Messages
  reply: "Répond à la commande ou au message.",
  reply_rich:
    "Répond avec, au choix, du texte, des embeds, des boutons, des menus déroulants, un sondage et des fichiers.",
  send_message: "Choisissez un salon de votre serveur, ou saisissez un ID ou un {modèle}.",
  send_rich_message:
    "Envoie un message riche avec, au choix, du texte, des embeds, des boutons, des menus, un sondage, des fichiers ou l'ID d'un message auquel répondre.",
  update_message:
    "Modifie le message dont le bouton ou le menu a été utilisé. Laissez le texte et les embeds vides pour ne changer que les boutons et menus.",
  message_poll: "Joint un sondage Discord natif (de 1 à 10 réponses, jusqu'à 32 jours).",
  poll_answer: "Une réponse d'un sondage Discord (jusqu'à 55 caractères).",
  message_attachment: "Joint au message un fichier texte, JSON ou CSV généré.",
  react: "Un emoji unicode, ou un emoji personnalisé écrit nom:id.",
  clear_reactions:
    "Retire toutes les réactions d'un message, ou seulement celles d'un emoji s'il est précisé.",
  edit_message: "Modifie l'un des messages existants du bot, par son ID.",
  delete_message_by_id: "Supprimer un message par son ID, avec l'ID du salon et celui du message.",
  end_poll: "Termine immédiatement un sondage Discord natif.",
  pin_message: "Épingle un message dans un salon. Nécessite Manage Messages.",
  unpin_message: "Désépingle un message dans un salon. Nécessite Manage Messages.",
  publish_message: "Publie un message d'un salon d'annonces vers les serveurs qui le suivent.",
  execute_webhook:
    "Publie un message via un webhook de ce serveur (accepte {created.webhook.id} et un ID de fil optionnel comme {created.channel.id}).",
  trigger_typing:
    "Affiche l'indicateur « en train d'écrire » du bot dans un salon pendant environ 10 secondes.",

  // Embeds
  embed: "Une carte embed Discord. La couleur est un code hexadécimal comme #5865F2.",
  embed_field: "Ajoute un champ à l'embed (25 au maximum).",
  embed_author: "Définit l'en-tête auteur de l'embed.",
  embed_footer: "Définit le texte de pied de l'embed.",
  embed_image: "Grande image affichée en bas de l'embed (http:// ou https://).",
  embed_thumbnail: "Petite image affichée en haut à droite de l'embed (http:// ou https://).",
  embed_url: "Rend le titre de l'embed cliquable (http:// ou https://).",

  // Interactions · Components
  component_button: "Un bouton interactif. Gérez les clics avec « when button ID … is clicked ».",
  component_link_button: "Ouvre une adresse web au clic (ne déclenche pas le bot).",
  component_select_menu:
    "Un menu déroulant (25 options au maximum). Gérez les choix avec « when select menu ID … is chosen ».",
  component_entity_select_menu:
    "Un sélecteur Discord rempli automatiquement avec les membres, les rôles ou les salons. Gérez les choix avec « when select menu ID … is chosen » et utilisez {selected}.",
  select_option: "Un choix d'un menu déroulant. Sa valeur devient {selected} quand il est choisi.",
  component_new_row:
    "Commence une nouvelle ligne de boutons sous les précédents (5 lignes par message au maximum).",
  show_modal:
    "Ouvre un formulaire (ce doit être la première réponse à une commande, un bouton ou un menu). Gérez l'envoi avec « when modal ID … is submitted ».",
  modal_text_input:
    "Un champ de texte dans un formulaire (5 par formulaire au maximum). Lisez-le à l'envoi avec {modal.ID}.",

  // API Channels & Threads
  create_thread_from_message:
    "Démarre un fil public sur le message qui a déclenché l'exécution ou sur celui visé par le clic droit.",
  create_thread: "Crée un fil public ou privé dans un salon textuel ou d'annonces.",
  create_forum_post: "Crée un post dans un salon forum ou média.",
  join_thread: "Fait rejoindre le fil au bot.",
  create_channel:
    "Crée un salon sur le serveur. Laissez la catégorie ou le sujet vides s'ils sont facultatifs. Utilisez {created.channel.id} ou {created.channel} dans les blocs suivants.",
  update_channel:
    "Modifie le nom, le sujet ou le mode lent d'un salon (laissez le nom ou le sujet vides, ou le mode lent sur « keep », pour les garder).",
  delete_channel: "Supprime un salon ou un fil (accepte {created.channel.id}).",
  set_channel_permission:
    "Applique ou réinitialise une permission spécifique d'un rôle ou d'un membre sur un salon.",
  update_thread: "Modifie le nom d'un fil, son archivage ou son verrouillage.",
  add_thread_member: "Ajoute un membre à un fil.",
  remove_thread_member: "Retire un membre d'un fil.",

  // API Webhooks & Events
  create_invite:
    "Crée une invitation vers un salon (0 = illimité). Utilisez {created.invite.url} ou {created.invite.code} dans les blocs suivants.",
  delete_invite:
    "Révoque une invitation du serveur par son code (accepte {invite.code} et {created.invite.code}).",
  create_scheduled_event:
    "Crée un événement programmé externe. Utilisez {created.event.id} dans les blocs suivants.",
  delete_scheduled_event:
    "Supprime un événement programmé (accepte {event.id} et {created.event.id}).",
  create_webhook: "Crée un webhook sur un salon et expose son ID dans {created.webhook.id}.",
  delete_webhook: "Supprime un webhook de ce serveur (accepte {created.webhook.id}).",
  create_stage_instance:
    "Démarre une conférence dans un salon Stage (sujet de 120 caractères au maximum).",
  update_stage_instance: "Modifie le sujet d'une conférence Stage en cours.",
  delete_stage_instance: "Termine la conférence en cours dans un salon Stage.",

  // API Guild & Members
  add_role:
    "Choisissez un rôle ou saisissez {option.role} / {selected}. Le rôle du bot doit être au-dessus.",
  remove_role:
    "Choisissez un rôle ou saisissez {option.role} / {selected}. Le rôle du bot doit être au-dessus.",
  set_member_role:
    "Ajoute ou retire un rôle à n'importe quel membre par son ID ({user.id}, {option.member}, {target.id}). Accepte {created.role.id}.",
  create_role:
    "Crée un rôle sur le serveur (couleur #RRGGBB facultative). Utilisez {created.role.id} ou {created.role} dans les blocs suivants.",
  delete_role: "Supprime un rôle du serveur (accepte {created.role.id}).",

  // API Moderation
  timeout_member:
    "Empêche un membre de communiquer, jusqu'à 28 jours. Utilisez {user.id}, {target.id} ou {option.member}. Le bot a besoin de Moderate Members.",
  remove_timeout: "Lève l'exclusion temporaire d'un membre.",
  set_nickname: "Change le pseudo d'un membre (laissez vide pour le réinitialiser).",
  moderate_voice:
    "Rend muet, rend sourd, déconnecte ou déplace un membre en vocal. Le salon de destination est obligatoire pour un déplacement.",
  kick_member:
    "Expulse un membre du serveur. Utilisez {user.id}, {target.id} ou {option.member}. Le bot a besoin de Kick Members.",
  ban_member:
    "Bannit un membre du serveur. Utilisez {user.id}, {target.id} ou {option.member}. Le bot a besoin de Ban Members.",
  unban_user: "Lève le bannissement d'un utilisateur par son ID. Le bot a besoin de Ban Members.",
  create_automod_rule:
    "Crée une règle AutoMod qui bloque des mots-clés (séparés par des virgules), avec un salon d'alerte facultatif.",
  delete_triggering_message:
    "Supprime le message qui a déclenché un déclencheur de message. Le bot a besoin de Manage Messages dans ce salon.",
  bulk_delete_messages:
    "Supprime de 2 à 100 messages récents (de moins de 14 jours). Nécessite Manage Messages.",
  direct_message_member:
    "Envoie un message privé. Utilisez {user.id}, {target.id} ou {option.member}.",

  // Flow
  flow_repeat:
    "Répète des actions jusqu'à 25 fois, en gardant au besoin le compteur (à partir de 1) dans une variable locale.",
  flow_for_each:
    "Parcourt jusqu'à 25 éléments non vides d'une liste de texte délimitée, espaces autour retirés.",
  flow_for_each_value:
    "Parcourt jusqu'à 25 valeurs d'une liste native sans les convertir en texte ; l'index optionnel commence à 0.",
  flow_break: "Sort de la boucle « repeat » ou « for each » en cours.",
  flow_continue: "Saute la fin du tour de boucle en cours et passe au suivant.",
  flow_cooldown:
    "Limite la fréquence des exécutions avec un délai d'attente par portée (gardé pour les membres et le serveur). Utilisez {cooldown.remaining} et {cooldown.until} dans la branche active.",
  flow_parallel:
    "Exécute de 2 à 4 actions indépendantes ensemble ; les réponses HTTP et ressources créées par les branches ne sont pas réutilisables ensuite.",
  flow_retry:
    "Réessaie une seule lecture Discord, indicateur de saisie ou requête HTTP GET avec un délai exponentiel borné ; les actions mutantes sont refusées.",
  flow_action_timeout:
    "Annule une seule lecture Discord, indicateur de saisie ou requête HTTP GET qui dépasse sa limite de temps.",
  flow_debounce:
    "Remplace l'événement personnalisé différé précédent pour cette clé et portée persistante ; le dernier payload est exécuté après le délai choisi.",
  flow_http_request:
    "Appelle une API externe en HTTPS (3 par exécution au maximum, délai de 5 s). Lisez ensuite la réponse avec {http.status}, {http.ok}, {http.body} et {http.json.PATH}.",
  flow_wait: "Jusqu'à 300 secondes, et 10 minutes pour une exécution entière.",
  flow_stop: "Termine ici l'exécution de ce déclencheur.",
  subflow_def:
    "Définit une suite d'actions réutilisable, que n'importe quel déclencheur appelle avec « run subflow ».",
  subflow_call: "Exécute un sous-flux nommé défini ailleurs dans l'espace de travail.",
};
