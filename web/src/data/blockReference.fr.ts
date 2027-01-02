/**
 * What each block does, in French: its tooltip in the editor and its text in the block
 * reference. `blockReference.test.ts` checks there is one entry per block.
 */
export const BLOCK_DESCRIPTIONS_FR: Record<string, string> = {
  rss_item:
    "Abonne le bot à un flux RSS ou Atom public. Après la première lecture, chaque nouvel article déclenche une exécution. WebSub accélère la réception si le flux annonce un hub. Le bot vérifie aussi le flux chaque minute.",
  rss_subscription:
    "Activez ou suspendez un abonnement défini par un déclencheur RSS. À la reprise, les articles publiés pendant la pause sont ignorés.",
  rss_read:
    "Lit un flux RSS ou Atom en HTTPS et envoie un objet à l’événement personnalisé choisi. Lisez par exemple items.0.title dans les données de cet événement.",
  websub_publish: "Demande au hub WebSub de relire l’URL publique de votre flux après publication.",
  value_rss_field:
    "Lit un champ du nouvel article RSS ou Atom. Utilisez title, link, id, published, author, description ou feed.",
  value_rss_parse:
    "Transforme du texte RSS ou Atom en objet contenant title, hub, topic et la liste items.",
  value_xml_parse:
    "Convertit du XML en objet. Chaque élément contient name, attributes et une liste children qui conserve l’ordre du texte et des éléments.",
  value_xml_stringify:
    "Produit du XML à partir d’un objet avec name, attributes et children. Le texte et les valeurs des attributs sont échappés.",
  // Interactions
  slash_command:
    "Une commande slash que les membres tapent sur votre serveur. Limitez « qui peut l'utiliser » pour la cacher par défaut à ceux qui ne sont pas modérateurs.",
  slash_subcommand:
    "Une sous-commande slash : laissez le groupe vide pour /commande sous-commande, ou renseignez-le pour /commande groupe sous-commande.",
  autocomplete:
    "S'exécute à chaque fois que quelqu'un écrit dans cette option d'une commande slash, pour proposer des choix avec « suggérer les choix ». Lisez le texte écrit et les autres options avec « option », et les listes enregistrées avec « variable ». Il accepte la logique, les valeurs et les variables de cette exécution, mais aucune action et aucun changement d'une variable enregistrée. Il ne compte pas comme une exécution.",
  user_command:
    "Apparaît au clic droit sur un utilisateur → Applications. Utilisez {target}, {target.id} ou {target.name}.",
  message_command:
    "Apparaît au clic droit sur un message → Applications. Utilisez {target.id}, {target.content}, {target.author} ou {target.author.id}.",
  button_click: "S'exécute quand quelqu'un clique sur un bouton avec cet ID.",
  select_menu_trigger:
    "S'exécute quand quelqu'un choisit une option, un membre, un rôle ou un salon dans un menu déroulant avec cet ID. Utilisez {selected} ou le bloc « valeur choisie ».",
  modal_submit:
    "S'exécute quand quelqu'un envoie un formulaire ouvert avec « ouvrir le formulaire ». Lisez les champs avec {modal.ID}.",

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
    "S'exécute à chaque changement d'un membre en vocal : il rejoint, quitte ou change de salon, mais aussi coupe son micro ou allume sa caméra. Utilisez {user} et {channel}.",
  voice_join:
    "S'exécute quand un membre se connecte en vocal. Avec un salon, s'exécute quand il y entre, même depuis un autre salon. Couper son micro ne déclenche rien. Utilisez {user} et {channel}.",
  voice_leave:
    "S'exécute quand un membre se déconnecte du vocal. Avec un salon, s'exécute quand il le quitte, même pour un autre salon. {channel} est le salon quitté.",
  voice_move:
    "S'exécute quand un membre passe d'un salon vocal à un autre : celui que vous choisissez, ou n'importe lequel. Utilisez {user}, {voice.previous_channel} et {channel}.",
  schedule:
    "S'exécute automatiquement à intervalle fixe tant que le bot est en ligne (de 1 minute à 30 jours). Redémarrer le bot ne remet pas l'intervalle à zéro.",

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
    "Les nombres se comparent comme des nombres, tout le reste comme du texte. « Contient » ignore la casse.",
  logic_operation:
    "« Et » est vrai quand les deux conditions le sont ; « ou » quand au moins une l'est.",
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
  value_number: "Un nombre, entier ou décimal.",
  value_option:
    "La valeur donnée à cette option de commande slash, vide si elle n'a pas été remplie.",
  value_selected:
    "La ou les valeurs, ou les ID, choisis dans le menu déroulant qui a déclenché l'exécution.",
  value_modal_field: "Le texte envoyé dans le champ de formulaire avec cet ID.",
  value_target:
    "Des informations sur l'utilisateur ou le message ciblé par le clic droit, dans une commande de menu contextuel.",
  value_random: "Un nombre entier entre les deux, bornes comprises.",
  value_math:
    "Des nombres entiers donnent un résultat entier : 7 / 2 vaut 3. Avec un décimal, comme 1.5, le résultat est un décimal exact.",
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
    "Ajoute un élément à une liste délimitée (en ignorant les doublons quand « sans doublon » est coché).",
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
  message_canvas:
    "Dessine une image créée dans l'éditeur d'images et l'envoie avec le message. Le bloc a un emplacement par valeur que l'image reçoit ; laissé vide, il prend la valeur par défaut.",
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
  embed_image:
    "Grande image affichée en bas de l'embed (http:// ou https://). Une image de votre Cloud convient aussi.",
  embed_thumbnail:
    "Petite image affichée en haut à droite de l'embed (http:// ou https://). Une image de votre Cloud convient aussi.",
  embed_url: "Rend le titre de l'embed cliquable (http:// ou https://).",

  // Interactions · Components
  component_button: "Un bouton interactif. Gérez les clics avec « quand le bouton … est cliqué ».",
  component_link_button: "Ouvre une adresse web au clic (ne déclenche pas le bot).",
  component_select_menu:
    "Un menu déroulant (25 options au maximum). Gérez les choix avec « quand un choix est fait dans le menu … ».",
  component_entity_select_menu:
    "Un sélecteur Discord rempli automatiquement avec les membres, les rôles ou les salons. Gérez les choix avec « quand un choix est fait dans le menu … » et utilisez {selected}.",
  select_option: "Un choix d'un menu déroulant. Sa valeur devient {selected} quand il est choisi.",
  component_new_row:
    "Commence une nouvelle ligne de boutons sous les précédents (5 lignes par message au maximum).",
  layout_text:
    "Un texte placé parmi les autres composants, avec la mise en forme de Discord (# pour un titre). Comme tous les blocs de mise en page, il transforme le message : ses éléments s'affichent dans l'ordre, sans embed ni sondage.",
  layout_section: "Un texte avec une image ou un bouton à sa droite.",
  layout_image:
    "Une image pour une galerie ou une section (http:// ou https://). L'URL accepte des variables comme {user.avatar} ; une image dont l'URL est vide à l'envoi est laissée de côté. Une image de votre Cloud convient aussi.",
  layout_gallery: "Affiche de 1 à 10 images ensemble.",
  layout_separator: "Un espace entre deux composants, avec ou sans trait.",
  layout_container:
    "Un cadre autour de textes, sections, galeries, séparateurs, boutons et menus, avec une couleur sur le côté. Il ne contient pas d'autre conteneur. Un message a 40 composants au maximum en tout.",
  show_modal:
    "Ouvre un formulaire (ce doit être la première réponse à une commande, un bouton ou un menu). Gérez l'envoi avec « quand le formulaire … est envoyé ».",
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
  create_temporary_voice:
    "Crée un salon vocal pour le membre qui vient de rejoindre le vocal et l'y déplace. Le salon est supprimé dès qu'il est vide. À placer sous « quand un membre rejoint le salon vocal », avec le salon à rejoindre pour obtenir le sien. La limite est un nombre de membres, 0 pour aucune. 50 à la fois au plus par serveur. {created.channel} est le nouveau salon.",
  update_channel:
    "Modifie le nom, le sujet ou le mode lent d'un salon (laissez le nom ou le sujet vides, ou le mode lent sur « inchangé », pour les garder).",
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
  warn_member:
    "Enregistre un avertissement contre un membre du serveur, avec sa raison, sa date et son auteur. L'événement doit citer le membre : celui qui l'a déclenché, sa cible, ou un membre écrit ou choisi, comme {option.member}.",
  remove_warning:
    "Efface un avertissement d'un membre, par le numéro affiché dans la liste des avertissements. L'exécution échoue si cet avertissement n'existe pas.",
  clear_warnings: "Efface tous les avertissements d'un membre sur le serveur.",
  warning_count:
    "Le nombre d'avertissements d'un membre sur le serveur, avec ceux donnés plus tôt dans la même exécution. Comparez-le pour sanctionner au troisième.",
  warning_list:
    "Les avertissements d'un membre, du plus ancien au plus récent. En lignes, chaque élément a le numéro, la date, le modérateur et la raison, prêt pour « afficher une liste en pages ». En détails, chaque élément est {number, reason, moderator_id, timestamp}.",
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
  flow_while:
    "Répète des actions tant que la condition est vraie, vérifiée avant chaque tour. L'exécution échoue si elle l'est encore après le dernier tour permis (25 au plus). La condition ne peut pas utiliser la réponse d'une requête HTTP ni d'une lecture Discord.",
  flow_for_each:
    "Parcourt jusqu'à 25 éléments non vides d'une liste de texte délimitée, espaces autour retirés.",
  flow_for_each_value:
    "Parcourt jusqu'à 25 valeurs d'une liste native sans les convertir en texte ; l'index optionnel commence à 0.",
  flow_break: "Sort de la boucle en cours.",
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
  ask_confirmation:
    "Pose une question à la personne avec deux boutons, puis exécute les actions placées sous celui qu'elle choisit. L'exécution se termine avec la question : le clic en lance une autre, qui est décomptée et garde les options, la cible et les variables locales. Seule cette personne peut répondre, une fois, dans les 15 minutes.",
  show_pages:
    "Répond avec une liste, un élément par ligne, et des boutons pour changer de page. Accepte une liste, ou un texte comme « épée, bouclier ». Changer de page n'est pas décompté comme une exécution. Seule la personne qui a lancé la commande peut le faire, pendant 15 minutes.",
  suggest_choices:
    "Propose ces choix sous l'option en cours d'écriture, 25 au plus en tout. Accepte une liste, ou un texte comme « épée, bouclier ». Un élément qui est un objet affiche son « name » et envoie sa « value ». Se place sous « quand quelqu'un écrit dans l'option ».",
  flow_stop: "Termine ici l'exécution de ce déclencheur.",
  subflow_def:
    "Définit une suite d'actions réutilisable, que n'importe quel déclencheur appelle avec « lancer le sous-flux ».",
  subflow_call: "Exécute un sous-flux nommé défini ailleurs dans l'espace de travail.",
  at_time:
    "S'exécute une fois à cette date Unix (UTC) tant que le bot est en ligne. Les dates passées ne sont pas rejouées.",
  calendar:
    "S'exécute à cette heure locale tous les jours, les jours de la semaine cochés, ou un jour du mois (le dernier jour des mois plus courts). Le fuseau, comme Europe/Paris ou UTC, suit les changements d'heure. Si le bot était hors ligne à ce moment, le déclencheur part à son retour s'il a lieu dans l'heure.",
  custom_event:
    "S'exécute dès qu'un autre déclencheur envoie cet événement personnalisé. Lisez la valeur reçue avec « données reçues avec l'événement personnalisé ».",
  on_error:
    "S'exécute une fois quand les actions d'un autre déclencheur échouent, par exemple si Discord refuse un bannissement. {error.message} et {error.trigger} disent ce qui s'est passé ; {user}, {channel} et les autres variables sont celles de l'exécution qui a échoué. Une réponse remplace « Une erreur est survenue », et elle est ignorée quand il n'y a personne à qui répondre. Ce déclencheur compte comme une exécution, et son propre échec ne le relance pas.",
  webhook_received:
    "S'exécute quand une requête HTTP POST arrive à l'adresse affichée dans les réglages du bot, où se règlent aussi les secrets de signature. Lisez le contenu avec {webhook.body}, {webhook.json.PATH}, {webhook.header.NAME}, {webhook.query.NAME} ou les blocs de la catégorie « HTTP et webhooks ».",
  defer_interaction:
    "Accuse réception tout de suite avant un travail lent. Placez-le avant les autres actions ; une réponse ultérieure remplace l'attente.",
  followup_interaction:
    "Envoie un message de plus pour la commande, le bouton, le menu ou le formulaire en cours. Il ne remplace jamais la première réponse.",
  send_temporary_message:
    "Publie un texte puis le supprime après 1 à 3 600 secondes. Le bot a besoin de Manage Messages dans le salon.",
  transfer_message:
    "Lit un message et le reproduit ailleurs. « Citer » garde l'auteur et un lien ; « copier » reprend le texte et les URL des fichiers ; « transférer » réunit l'auteur, un lien et les URL des fichiers.",
  edit_original_interaction_response:
    "Remplace la réponse déjà donnée, embeds et composants compris. L'attente est gérée automatiquement si besoin.",
  delete_original_interaction_response:
    "Supprime la réponse déjà donnée. L'attente est gérée automatiquement si besoin.",
  remove_user_reaction:
    "Retire la réaction d'un utilisateur pour un emoji. Le bot a besoin de Manage Messages dans le salon.",
  update_scheduled_event:
    "Modifie le nom d'un événement programmé et, au choix, sa description. Accepte {event.id} et {created.event.id}.",
  update_webhook:
    "Modifie le nom d'un webhook et, au choix, le déplace vers un autre salon (accepte {created.webhook.id}).",
  update_role:
    "Modifie le nom d'un rôle, sa couleur facultative, son affichage séparé et s'il peut être mentionné. Accepte {created.role.id}.",
  set_role_position:
    "Déplace un rôle dans la hiérarchie du serveur. La position 1 est juste au-dessus de @everyone ; le rôle du bot doit rester au-dessus. Accepte {created.role.id}.",
  create_guild_sticker:
    "Crée un autocollant du serveur à partir d'un fichier en Base64 de 512 Kio au maximum. Le bot a besoin de Manage Expressions.",
  update_guild_sticker:
    "Modifie le nom, la description et les tags d'un autocollant. Accepte {created.sticker.id} ; le bot a besoin de Manage Expressions.",
  create_guild_emoji:
    "Crée un emoji du serveur à partir d'une image PNG, JPEG, WebP ou GIF en URI de données Base64, et donne {created.emoji.id}. Le bot a besoin de Manage Expressions.",
  delete_guild_emoji:
    "Supprime un emoji du serveur par son ID (accepte {created.emoji.id}). Le bot a besoin de Manage Expressions.",
  update_guild_emoji:
    "Renomme un emoji du serveur (accepte {created.emoji.id}). Le bot a besoin de Manage Expressions.",
  delete_guild_sticker:
    "Supprime un autocollant du serveur par son ID (accepte {created.sticker.id}). Le bot a besoin de Manage Expressions.",
  update_guild:
    "Change le nom du serveur, son icône ou les deux. L'icône est une URI data:image/png|jpeg|webp|gif;base64,… Le bot a besoin de Manage Server.",
  update_guild_widget:
    "Active ou désactive le widget public du serveur et, au choix, règle ou retire son salon d'invitation. Le bot a besoin de Manage Server.",
  update_guild_rules_channel:
    "Règle ou retire le salon du règlement d'un serveur communautaire. Discord exige un serveur communautaire ; le bot a besoin de Manage Server.",
  update_guild_public_updates_channel:
    "Règle ou retire le salon des annonces de la communauté. Discord exige un serveur communautaire ; le bot a besoin de Manage Server.",
  update_guild_system_channel:
    "Règle ou retire le salon des messages système de Discord. Le bot a besoin de Manage Server.",
  update_automod_rule:
    "Modifie le nom d'une règle AutoMod et son activation, sans toucher à ses mots-clés ni à ses actions.",
  delete_automod_rule: "Supprime une règle AutoMod par son ID.",
  logic_switch_three:
    "Calcule la valeur une seule fois, puis exécute le premier cas égal, ou le cas « autrement ». Utilisez + et − pour ajouter ou retirer un cas.",
  logic_is_defined: "Faux uniquement pour rien (null). Un texte vide, zéro et faux existent.",
  logic_same_type:
    "Vrai quand les deux valeurs ont le même type : texte, nombre entier, décimal, vrai / faux, liste ou objet.",
  logic_list_contains_value: "Vérifie si une liste contient exactement cette valeur.",
  logic_object_has_key: "Vérifie si une clé existe, même quand sa valeur est null.",
  logic_regex_matches:
    "Teste une expression régulière (syntaxe Rust). Un motif invalide arrête l'exécution avec une erreur claire.",
  logic_regex_is_valid:
    "Vérifie qu'un motif est valide pour le moteur Rust, sans arrêter l'exécution.",
  value_regex_find_first:
    "Renvoie la première correspondance complète, ou un texte vide s'il n'y en a pas.",
  value_regex_find_all:
    "Renvoie la liste de toutes les correspondances complètes, vide s'il n'y en a pas.",
  value_regex_replace:
    "Remplace chaque correspondance. Utilisez $1, $2 ou $nom pour reprendre un groupe capturé.",
  value_regex_named_group:
    "Renvoie un groupe nommé de la première correspondance. Définissez-le en syntaxe Rust, par exemple (?P<id>\\d+).",
  logic_xor: "Vrai quand une seule des deux conditions est vraie.",
  logic_has_any_role: "Vérifie si le membre a au moins un des rôles d'une liste d'ID.",
  logic_has_all_roles: "Vérifie si le membre a tous les rôles d'une liste d'ID non vide.",
  logic_member_is_timed_out:
    "Vrai tant que Discord signale une exclusion temporaire en cours pour le membre. Faux quand aucun membre n'est disponible.",
  value_user_account_age:
    "L'âge en secondes du compte Discord à l'origine de l'exécution, tiré de son ID. Vaut 0 sans utilisateur.",
  value_member_join_age:
    "Le nombre de secondes depuis l'arrivée du membre sur ce serveur. Vaut 0 si Discord n'a pas fourni le membre.",
  value_null: "Une valeur manquante, volontairement.",
  value_empty_list: "Une liste sans élément.",
  value_empty_object: "Un objet sans clé.",
  value_decimal:
    "Un nombre décimal exact, pour les prix, les pourcentages et tout ce qui ne doit pas être arrondi.",
  value_member_roles: "La liste des ID des rôles du membre à l'origine de l'exécution.",
  value_message_attachment_urls:
    "La liste des URL des fichiers joints au message déclencheur. Vide sans message ou sans fichier.",
  value_message_embeds:
    "La liste des embeds du message déclencheur. Lisez leurs clés : title, description, url, author, footer, image_url, thumbnail_url, fields, color et timestamp.",
  value_current_context:
    "Une information sur l'événement Discord en cours. Les champs de réaction n'existent que pour les réactions ; l'ID d'emoji est vide pour un emoji Unicode.",
  logic_current_user_is_bot:
    "Vrai quand le compte Discord en cours est un bot. Faux si Discord n'a pas fourni d'utilisateur.",
  logic_current_channel_is_nsfw:
    "Vrai quand Discord indique que le salon en cours est réservé aux +18. Faux si l'information manque.",
  value_custom_event_payload:
    "Lit un chemin comme profile.rank ou items[0] dans les données de l'événement personnalisé en cours. Renvoie null s'il est absent.",
  value_created_task_id:
    "L'identifiant (UUID) de la dernière tâche programmée pendant cette exécution.",
  value_webhook_payload:
    "Lit un chemin comme order.id ou items[0].sku dans le corps JSON du webhook reçu, ou tout le corps si le chemin est vide. Renvoie null s'il est absent.",
  value_webhook_header:
    "Lit un en-tête HTTP du webhook reçu, par exemple x-github-event, sans tenir compte de la casse. Les en-têtes sensibles comme Authorization et Cookie sont masqués.",
  value_discord_mention:
    "Transforme un ID Discord valide en mention d'utilisateur, de salon ou de rôle.",
  value_message_link:
    "Construit l'adresse d'un message Discord à partir des ID du serveur, du salon et du message.",
  value_generate_uuid:
    "Crée un UUID v4 au hasard pour identifier un enregistrement. Ce n'est pas un secret.",
  value_number_unary:
    "Un calcul décimal exact. La racine carrée demande un nombre positif ou nul, le logarithme un nombre positif.",
  value_number_binary:
    "Un calcul décimal exact. « A en % de B » vaut A / B × 100 ; « A % de B » vaut A × B / 100.",
  value_clamp: "Garde un nombre entre deux bornes, quel que soit leur ordre.",
  value_map_range: "Convertit proportionnellement un nombre d'un intervalle à un autre.",
  value_random_decimal:
    "Choisit un décimal exact, avec jusqu'à six chiffres après la virgule, bornes comprises.",
  logic_number_test: "Teste une valeur sans la changer. Pair et impair demandent un nombre entier.",
  logic_between: "Vrai quand le nombre est entre les deux bornes.",
  logic_is_discord_id:
    "Vrai pour un ID Discord seul, de 17 à 20 chiffres, et non pour une mention.",
  logic_is_email: "Vérifie la forme d'une adresse e-mail, sans y envoyer de message.",
  logic_is_url: "Vérifie la forme d'une adresse HTTP ou HTTPS complète, sans l'appeler.",
  value_text_replace_first: "Remplace seulement la première occurrence d'un morceau de texte.",
  value_text_replace_many:
    "Remplace plusieurs textes à la fois, chacun par celui qui suit sa flèche. Utilisez + et − pour ajouter ou retirer une ligne. Tout est remplacé en un seul passage : l'ordre des lignes ne change rien.",
  value_html_to_markdown:
    "Transforme du HTML en Markdown Discord : paragraphes, titres, listes, liens, gras, italique, citations et code. Les entités comme &quot; sont lues aussi.",
  value_markdown_to_html:
    "Transforme du Markdown Discord en HTML. Le reste du texte est échappé. Lit jusqu'à 4 096 caractères.",
  value_strip_html:
    "Garde le texte d'un HTML, sans ses balises. Chaque paragraphe, élément de liste et ligne de tableau a sa propre ligne.",
  value_decode_html:
    "Lit les entités HTML : &lt; devient < et &#39; devient une apostrophe. Les balises restent telles quelles.",
  value_escape_html:
    "Écrit &, <, > et les guillemets en entités HTML, pour qu'une page affiche le texte tel quel.",
  value_text_case:
    "Écrit un texte comme le nom d'une clé ou d'un salon, sans accents : My first key donne myFirstKey, my_first_key ou my-first-key.",
  value_slug:
    "Écrit un texte comme la fin d'une adresse web : lettres minuscules et chiffres sans accents, avec - entre les mots.",
  value_remove_accents:
    "Écrit é comme e et ç comme c, pour comparer ou chercher des textes. Les autres alphabets restent tels quels.",
  value_text_between:
    "Le texte après le premier début, jusqu'à la fin qui suit. Laissez le début ou la fin vide pour commencer ou finir avec le texte. Vide si l'un des deux n'est pas trouvé.",
  value_url_part:
    "Lit une partie d'une adresse web. La fin du chemin est ce qui suit son dernier /. Vide si le texte n'est pas une adresse http ou https.",
  value_url_parameter:
    "Lit ce qui suit ?nom= ou &nom= dans une adresse web. Vide si l'adresse ne l'a pas.",
  value_text_hash:
    "Donne toujours le même code court pour le même texte. Ne gardez pas de mots de passe ainsi : MD5, SHA-1 et CRC32 servent seulement à vérifier qu'un texte n'a pas changé.",
  value_text_hmac:
    "Signe un texte avec une clé, pour les services qui demandent une signature HMAC. La clé ne peut pas être un secret du bot : toute personne qui peut ouvrir ses blocs peut la lire.",
  value_text_encode:
    "Écrit les octets d'un texte dans une base : Hi donne 4869 en base 16. Lit jusqu'à 4 096 caractères.",
  value_text_decode:
    "Relit un texte écrit dans une base : 4869 en base 16 donne Hi. Échoue si le texte n'est pas valide dans cette base.",
  value_number_base:
    "Écrit un nombre entier dans une autre base, de 2 à 36 : 255 en base 10 donne FF en base 16. Échoue si un chiffre n'existe pas dans la première base.",
  value_text_substring:
    "Renvoie des caractères à partir d'un indice qui commence à 0, en s'arrêtant à la fin du texte.",
  value_text_char_at:
    "Renvoie le caractère à un indice qui commence à 0, ou un texte vide en dehors du texte.",
  value_text_index_of:
    "Renvoie l'indice du caractère, à partir de 0, ou -1 si le texte est absent.",
  value_text_truncate:
    "Raccourcit un texte au nombre de caractères voulu, et n'ajoute la fin que s'il a été raccourci.",
  value_text_pad: "Complète un texte jusqu'à la longueur voulue.",
  value_text_repeat: "Répète un texte, dans la limite de longueur d'un message Discord.",
  value_parse_number:
    "Transforme un texte, un vrai / faux ou un nombre en décimal exact. « Entier » retire les chiffres après la virgule.",
  value_format_number: "Écrit un nombre avec des séparateurs de milliers et de 0 à 6 décimales.",
  value_parse_boolean:
    "Vrai pour true, yes, 1 ou on, sans tenir compte de la casse ni des espaces autour.",
  value_random_choice_weighted:
    "Choisit une position commune aux deux listes. Seuls les poids entiers positifs comptent ; sans paire valide, renvoie null.",
  value_date_now:
    "La date de l'événement en secondes Unix. Elle reste la même pendant toute l'exécution.",
  value_date_parse_iso: "Transforme une date ISO-8601, ou AAAA-MM-JJ en UTC, en secondes Unix.",
  value_date_from_parts:
    "Construit une date Unix en UTC à partir de l'année, du mois, du jour, de l'heure, des minutes et des secondes.",
  value_date_from_parts_timezone:
    "Construit une date à partir d'une heure locale dans un fuseau IANA. Une heure ambiguë en automne donne la première ; une heure inexistante au printemps est refusée.",
  value_date_add: "Ajoute une durée fixe à une date Unix.",
  value_date_difference:
    "Renvoie l'écart entre deux dates Unix en unités entières, négatif si la seconde précède la première.",
  value_date_part: "Lit le jour, le mois, l'heure… d'une date Unix, en UTC.",
  value_date_part_timezone:
    "Lit le jour, le mois, l'heure… d'une date dans un fuseau IANA, changements d'heure compris.",
  value_date_format: "Écrit une date Unix en UTC.",
  value_date_format_offset:
    "Écrit une date avec un décalage UTC fixe, de -840 à 840 minutes, sans changement d'heure.",
  value_date_format_timezone:
    "Écrit une date dans un fuseau IANA comme Europe/Paris, changements d'heure compris.",
  value_date_boundary: "Renvoie 00:00:00 ou 23:59:59 UTC du même jour.",
  value_date_boundary_timezone:
    "Renvoie le début ou la fin du jour local dans un fuseau IANA, changements d'heure compris.",
  value_discord_timestamp_at:
    "Construit une balise Discord <t:UNIX:style>, affichée dans la langue de chacun, à partir d'une date Unix.",
  value_type_of: "Renvoie null, boolean, integer, decimal, text, list ou object.",
  value_length_of:
    "Compte les caractères d'un texte, les éléments d'une liste ou les clés d'un objet. Vaut 0 pour le reste.",
  value_list_split: "Crée une liste à partir d'un texte. Chaque élément est un texte.",
  value_list_join: "Transforme une liste en texte.",
  value_csv_parse: "Découpe un texte séparé par des virgules, guillemets compris.",
  value_csv_stringify:
    "Transforme une liste en CSV, en protégeant les virgules, les guillemets et les retours à la ligne.",
  value_list_first: "Renvoie null si la liste est vide.",
  value_list_last: "Renvoie null si la liste est vide.",
  value_list_slice: "Renvoie une partie de la liste, à partir d'un indice qui commence à 0.",
  value_list_reverse: "Renvoie une copie de la liste dans l'ordre inverse.",
  value_list_sort: "Trie les valeurs selon leur texte affiché.",
  value_list_shuffle: "Renvoie la liste dans un ordre au hasard.",
  value_list_unique: "Garde la première apparition de chaque valeur identique.",
  value_list_filter_empty: "Retire les valeurs null, vides ou faites d'espaces.",
  value_list_length_native: "Compte tous les éléments d'une liste.",
  value_list_index_of: "Renvoie l'indice, à partir de 0, ou -1 si la valeur est absente.",
  value_list_set:
    "Renvoie une copie où l'élément existant à cet indice, à partir de 0, est remplacé.",
  value_list_append_native: "Renvoie une nouvelle liste avec l'élément ajouté à la fin.",
  value_list_concat: "Renvoie une nouvelle liste avec la première, puis la seconde.",
  value_list_count_value: "Compte les valeurs exactement égales dans la liste.",
  value_list_remove_value: "Renvoie une nouvelle liste sans aucun élément exactement égal.",
  value_list_remove_at:
    "Renvoie une copie sans l'élément à cet indice, à partir de 0, s'il existe.",
  value_json_parse: "Transforme un texte JSON valide en liste, en objet ou en valeur.",
  value_json_stringify: "Transforme une valeur en texte JSON.",
  value_json_path:
    "Lit un objet ou une liste avec un chemin simple comme profile.name ou items[0].",
  value_object_create:
    "Crée un objet d'une clé. Ajoutez les suivantes avec « objet … avec la clé ».",
  value_object_get: "Renvoie null si la clé n'existe pas.",
  value_object_set: "Renvoie une copie avec la clé ajoutée ou remplacée.",
  value_object_remove: "Renvoie une copie sans cette clé.",
  value_object_keys: "La liste des clés de l'objet.",
  value_object_values: "La liste des valeurs de l'objet, dans l'ordre des clés.",
  value_object_entries: "La liste des objets {key, value}, dans l'ordre des clés.",
  value_object_merge: "Réunit deux objets. Les clés du second remplacent celles du premier.",
  variable_default:
    "Utilise la valeur de repli seulement si la variable n'a jamais été remplie. Un null enregistré reste null.",
  variable_keys:
    "Renvoie jusqu'à 100 noms de variables, par ordre alphabétique. Laissez le début vide pour toutes les lister.",
  stored_variable:
    "Lit une variable enregistrée dont le nom est calculé. Ce nom doit donner de 1 à 32 lettres minuscules, chiffres ou _.",
  score_get: "Le score enregistré d'un participant, ou 0 s'il n'est pas encore classé.",
  scoreboard:
    "La liste des {id, score, rank}, du meilleur score au moins bon, puis par ID. Parcourez-la avec « pour chaque ».",
  stored_variable_set:
    "Enregistre une variable dont le nom est calculé. Ce nom doit donner de 1 à 32 lettres minuscules, chiffres ou _.",
  variable_set_ttl: "Enregistre une valeur qui s'efface toute seule, après 1 seconde à 30 jours.",
  variable_compare_and_set:
    "N'écrit que si la valeur actuelle est exactement celle attendue, sans qu'une autre exécution puisse passer entre les deux. Note vrai ou faux dans la variable choisie.",
  variable_delete:
    "Supprime une valeur enregistrée. Une variable de cette exécution disparaît pour la suite de l'exécution.",
  variable_list_append:
    "Ajoute un élément à une liste enregistrée, en même temps que le reste de l'exécution.",
  variable_list_remove: "Retire d'une liste enregistrée tous les éléments exactement égaux.",
  variable_object_set:
    "Crée ou modifie une clé d'un objet enregistré, en même temps que le reste de l'exécution.",
  storage_transaction:
    "Enregistre ensemble toutes les écritures qu'il contient. Si l'une échoue, aucune n'est gardée. Les actions Discord et les attentes n'y sont pas permises.",
  mutex_acquire:
    "Pose un verrou seulement s'il est libre. La clé vaut null s'il est pris ; donnez-la au bloc de déverrouillage. Un verrou expire après 5 minutes au maximum.",
  mutex_release:
    "Retire le verrou seulement si la clé est encore la bonne ; un verrou expiré ou posé par un autre n'est jamais retiré.",
  score_set:
    "Règle le score enregistré d'un participant. Le tableau des scores est un objet, modifié en même temps que le reste de l'exécution.",
  score_change: "Ajoute au score enregistré d'un participant. Un score absent part de zéro.",
  flow_wait_until:
    "Attend une date exacte, 300 secondes plus tard au maximum. Pour attendre plus longtemps, programmez une tâche.",
  flow_debug_log:
    "Écrit un message dans le journal du bot, sans rien poster sur Discord. Les variables de serveur sont masquées.",
  flow_trace_branch:
    "Note le chemin suivi dans le journal du bot, sans rien poster sur Discord. Les variables de serveur sont masquées.",
  flow_measure_duration:
    "Mesure le temps réel des actions qu'il contient et l'écrit dans le journal du bot.",
  flow_increment_metric:
    "Augmente un compteur enregistré pour ce bot. Son nom utilise des lettres minuscules, des chiffres et _.",
  flow_sample: "N'exécute les actions que pour le pourcentage d'exécutions choisi.",
  flow_notify_owner:
    "Envoie un message privé au propriétaire du bot. Placez-le dans la partie « en cas d'erreur » d'un bloc « essayer » pour être prévenu des erreurs.",
  flow_throttle:
    "Comme un délai de récupération : note dans la portée choisie la prochaine date autorisée, et exécute la partie « trop tôt » en attendant.",
  flow_http_json_request:
    "Envoie un objet, une liste ou une valeur en JSON. Content-Type vaut application/json, sauf si vous donnez cet en-tête. Les essais, le temps limite et les pages se règlent comme dans le bloc HTTP.",
  flow_discord_read:
    "Lit une information sur Discord. Pour un message, un fichier ou des permissions, le second ID est celui du salon ; pour la hiérarchie, celui du second rôle. L'indice de fichier commence à 0. Lisez le résultat ensuite avec {discord.read.json.PATH}, {discord.read.count} ou {discord.read.found}.",
  flow_webhook_response:
    "Renvoie à l'appelant du webhook un statut HTTP, des en-têtes et un texte.",
  flow_webhook_json_response:
    "Renvoie à l'appelant du webhook un statut HTTP, des en-têtes et une valeur en JSON.",
  flow_assert: "Arrête l'exécution avec ce message quand la condition est fausse.",
  flow_throw: "Arrête l'exécution tout de suite avec ce message d'erreur.",
  flow_try_catch:
    "Exécute la seconde partie quand une action de la première échoue. Le texte de l'erreur est noté dans la variable choisie.",
  flow_return:
    "Termine le sous-flux en cours. Sa valeur facultative devient la variable d'exécution « result » de l'appelant.",
  emit_custom_event:
    "Exécute tout de suite tous les déclencheurs de cet événement personnalisé. Les données peuvent être un objet, une liste ou une simple valeur.",
  flow_schedule_task:
    "Enregistre une tâche à exécuter une fois et note son identifiant dans la variable choisie. Le déclencheur de l'événement reçoit les données même après un redémarrage.",
  flow_cancel_task:
    "Annule une tâche programmée par son identifiant, par exemple celui de la tâche tout juste créée.",
  editor_comment: "Une note enregistrée dans l'éditeur. Elle n'est jamais envoyée au bot.",
  editor_region:
    "Regroupe des blocs. Repliez la section depuis son menu contextuel ; elle ne change rien à l'exécution.",
  value_list_of:
    "La liste des valeurs que vous y mettez, dans l'ordre. + et − ajoutent ou retirent une place. Un nombre tapé dans une place est un nombre, tout le reste est un texte.",
  value_object_of:
    "Un objet : des valeurs qui portent chacune un nom, leur clé. + et − ajoutent ou retirent une clé. Si une clé apparaît deux fois, la dernière valeur l'emporte.",
};
