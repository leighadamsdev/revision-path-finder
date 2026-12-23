"""Detailed English Literature checklist: one unit per set text, so students tick only what they study.

Used by build-board-topics.py. Each text lists what a student must know: plot, characters,
themes, context, methods and quotations. Quotations are short and should be checked against
the student's edition before printing.
"""


def text_unit(title, sub, lines):
    """A set text as one unit. `lines` is a list of (topic, detail) pairs."""
    return {
        "unit": f"{title} ({sub})",
        "choose": True,
        "elements": [
            {"label": f"{title}: {topic}", "detail": detail} for topic, detail in lines
        ],
    }


def standard(title, plot, characters, themes, context, methods, quotes):
    lines = [("plot and key moments", plot)]
    lines += [(f"character {c}", d) for c, d in characters]
    lines += [(f"theme of {t}", d) for t, d in themes]
    lines += [("context", context), ("writer's methods", methods), ("key quotations", quotes)]
    return lines


AQA_SHAKESPEARE = [
    text_unit("Macbeth", "Shakespeare", standard(
        "Macbeth",
        "Witches' prophecy; Duncan murdered; Banquo killed; Macduff's family killed; Birnam Wood; Macbeth killed",
        [("Macbeth", "from loyal thane to tyrant"), ("Lady Macbeth", "the driving force, whose guilt breaks her"), ("Banquo", "the foil, who keeps his integrity")],
        [("ambition", "how it corrupts and is never satisfied"), ("guilt", "blood, sleep and hands as symbols of conscience"), ("kingship and tyranny", "divine right versus a usurper")],
        "Jacobean England; James I; Gunpowder Plot (1605); the Stuart line traced to Banquo",
        "imagery of blood, light, darkness and clothing; soliloquy; dramatic irony; equivocation",
        "\"Stars, hide your fires\"; \"Is this a dagger\"; \"Out, damned spot\"; \"Tomorrow, and tomorrow\"",
    )),
    text_unit("Romeo and Juliet", "Shakespeare", standard(
        "Romeo and Juliet",
        "Feud and masked ball; balcony scene; secret marriage; Tybalt and Mercutio killed; poison and tomb",
        [("Romeo", "impulsive, moves from infatuation to a deeper love"), ("Juliet", "grows from obedient daughter to independent woman"), ("Friar Laurence", "good intentions that cause disaster")],
        [("love", "romantic and physical, idealised then tested"), ("conflict and violence", "the feud and its cost"), ("fate", "the prologue and the sense of doom")],
        "Elizabethan marriage customs; honour and family; the Montague–Capulet feud",
        "sonnet and dramatic irony; light and dark imagery; oxymoron; time and haste",
        "\"O Romeo, Romeo\"; \"A plague o' both your houses\"; \"These violent delights have violent ends\"",
    )),
    text_unit("The Tempest", "Shakespeare", standard(
        "The Tempest",
        "Shipwreck; Prospero's island; Miranda and Ferdinand; plot against Alonso; Prospero forgives and gives up magic",
        [("Prospero", "wronged duke who seeks revenge and then forgives"), ("Miranda", "innocent, raised on the island"), ("Caliban", "the colonised other whom Prospero treats cruelly")],
        [("power and control", "Prospero's magic and authority"), ("forgiveness", "his choice at the end"), ("colonialism", "Caliban and the island")],
        "colonial expansion; the New World; Jacobean ideas of kingship and magic",
        "masque; magic and illusion; dramatic tempest; verse versus prose",
        "\"We are such stuff as dreams are made on\"; \"Hell is empty\"; \"This thing of darkness I acknowledge mine\"",
    )),
    text_unit("The Merchant of Venice", "Shakespeare", standard(
        "The Merchant of Venice",
        "Bassanio borrows from Shylock; the bond; Portia's trial; the rings; Shylock's loss",
        [("Shylock", "wronged, vengeful, humanised by his speech"), ("Portia", "wise and resourceful, with the quality of mercy"), ("Antonio", "the merchant bound to the bond")],
        [("mercy and justice", "Portia's speech and the trial"), ("prejudice", "anti-Semitism and how Shylock is treated"), ("friendship", "Antonio and Bassanio")],
        "Elizabethan attitudes to Jews; usury; Venice as a trading centre",
        "trial scene; contrast of Belmont and Venice; prose and verse; irony",
        "\"The quality of mercy is not strained\"; \"If you prick us, do we not bleed?\"; \"Hath not a Jew eyes?\"",
    )),
    text_unit("Much Ado About Nothing", "Shakespeare", standard(
        "Much Ado About Nothing",
        "Beatrice and Benedick's wit; Hero's false accusation; Claudio's rejection; the trick; Benedick challenged",
        [("Beatrice", "witty and independent, wants justice"), ("Benedick", "wit that hides feeling; changes his mind"), ("Hero", "virtuous and silenced")],
        [("love and courtship", "the mocking courtship of Beatrice and Benedick"), ("deception", "the trick, eavesdropping and false accusations"), ("honour and reputation", "Hero's shame")],
        "Messina and the comedies; honour and marriage in Elizabethan society",
        "comic prose and verse; eavesdropping scenes; wordplay; dramatic irony",
        "\"Kill Claudio\"; \"Sigh no more, ladies\"; Beatrice's speech on loyalty to Hero",
    )),
    text_unit("Julius Caesar", "Shakespeare", standard(
        "Julius Caesar",
        "Caesar's assassination; Brutus's speech; Antony's funeral speech; civil war; Brutus's death",
        [("Brutus", "honourable but misguided, the tragic hero"), ("Cassius", "manipulative, drives the plot"), ("Mark Antony", "skilful orator who turns the crowd")],
        [("power and politics", "rule of Rome and the cost of tyranny"), ("honour", "what makes a noble man"), ("fate and free will", "\"the fault … is not in our stars\"")],
        "Roman history; Elizabethan ideas of order and rebellion",
        "rhetoric and oratory; dramatic irony; soliloquy; omens",
        "\"Et tu, Brute?\"; \"Friends, Romans, countrymen\"; \"Cowards die many times before their deaths\"",
    )),
]

AQA_NOVELS = [
    text_unit("Dr Jekyll and Mr Hyde", "19th-century novel", standard(
        "Dr Jekyll and Mr Hyde",
        "Utterson investigates; Carew murdered; Hyde's identity revealed; Jekyll's confession",
        [("Jekyll", "respectable doctor whose double life is his downfall"), ("Hyde", "the embodiment of repressed desire"), ("Utterson", "the rational lawyer who investigates")],
        [("duality", "good and evil within one person"), ("respectability", "Victorian hypocrisy"), ("science", "the limits of scientific experiment")],
        "Victorian morality; Darwinism; fear of degeneration",
        "gothic setting; multiple narrators; letters and documents; the fog and the city",
        "\"man is not truly one, but truly two\"",
    )),
    text_unit("A Christmas Carol", "19th-century novel", standard(
        "A Christmas Carol",
        "Scrooge visited by three spirits; redemption; Tiny Tim and the Cratchits",
        [("Scrooge", "miser who changes through the visions"), ("Bob Cratchit", "poor, loyal and generous"), ("Tiny Tim", "symbol of innocence and hope")],
        [("redemption", "Scrooge's change"), ("poverty and charity", "the Cratchits and the Victorian poor"), ("Christmas and family", "community and goodwill")],
        "Victorian poverty; Poor Law; the Industrial Revolution",
        "staves; ghosts and symbolism; repetition; direct address",
        "\"Bah! Humbug!\"; \"God bless us, every one!\"",
    )),
    text_unit("Great Expectations", "19th-century novel", standard(
        "Great Expectations",
        "Pip meets Magwitch; becomes a gentleman; Estella; Magwitch returns; Pip's ruin and redemption",
        [("Pip", "ambitious, learns humility and self-knowledge"), ("Miss Havisham", "bitter, guilt-ridden, shaped by betrayal"), ("Estella", "beautiful but cold, shaped by Havisham")],
        [("class and social mobility", "Pip's ambitions and the cost of class"), ("guilt and crime", "Magwitch and the convict"), ("love and expectation", "Pip and Estella")],
        "Victorian class; the Poor Law; the Industrial Revolution",
        "first-person retrospective narration; symbolism of the forge and Satis House; coincidence",
        "Teach your edition's key lines for the first meeting with Magwitch, Satis House and the ending",
    )),
    text_unit("Jane Eyre", "19th-century novel", standard(
        "Jane Eyre",
        "Jane's childhood at Gateshead and Lowood; Thornfield; Rochester's secret; the wedding interrupted; Jane leaves; Jane returns",
        [("Jane", "independent, morally strong, seeks equality"), ("Rochester", "passionate but hides a secret"), ("Bertha Mason", "the hidden wife, a dark double of Jane")],
        [("independence", "Jane's search for freedom"), ("religion and morality", "St John and Jane's choice"), ("class and gender", "Victorian expectations for women")],
        "Victorian gender roles; Gothic fiction; the position of governesses",
        "first-person narration; Gothic setting; Bible and nature imagery; key symbolic moments",
        "\"I am no bird; and no net ensnares me\"",
    )),
    text_unit("Frankenstein", "19th-century novel", standard(
        "Frankenstein",
        "Victor creates the creature; creature rejected; creature's education and revenge; Victor's chase",
        [("Victor Frankenstein", "ambitious scientist who abandons responsibility"), ("the creature", "sympathetic, then monstrous through rejection"), ("Elizabeth", "innocent, murdered")],
        [("ambition and responsibility", "Victor's obsession and his failure to care"), ("nature and science", "the limits of creation"), ("isolation", "the creature's loneliness")],
        "Romanticism; scientific discovery; Mary Shelley's gothic tradition",
        "frame narrative; letters; Gothic and sublime nature; the creature's speeches",
        "\"Beware; for I am fearless, and therefore powerful\"",
    )),
    text_unit("Pride and Prejudice", "19th-century novel", standard(
        "Pride and Prejudice",
        "Bennet sisters and marriage; Darcy's first proposal; Wickham; Lydia's elopement; Darcy and Elizabeth reconcile",
        [("Elizabeth Bennet", "witty and judgemental, learns to see clearly"), ("Mr Darcy", "proud, changes through self-knowledge"), ("Mrs Bennet", "anxious for her daughters' marriages")],
        [("marriage and class", "marriage for money and status"), ("pride and prejudice", "how first impressions mislead"), ("gender and independence", "women's limited choices")],
        "Regency society; entail and inheritance; the marriage market",
        "irony and free indirect speech; social comedy; letters; dialogue",
        "\"It is a truth universally acknowledged\"",
    )),
    text_unit("The Sign of Four", "19th-century novel", standard(
        "The Sign of Four",
        "Holmes and Watson take on Mary Morstan's case; the treasure of Agra; the chase on the Thames; the solution",
        [("Holmes", "logical, observant and unconventional"), ("Watson", "narrator, loyal and practical"), ("Jonathan Small", "the vengeful villain")],
        [("logic and deduction", "Holmes's method and how it solves the case"), ("empire and colonial guilt", "the Indian treasure and British greed"), ("crime and justice", "revenge and the law")],
        "Victorian detective fiction; British imperialism; forensic science",
        "first-person narration; deduction scenes; the Thames chase; dialogue",
        "\"when you have eliminated the impossible\"",
    )),
]


def aqa_paper1_units():
    """The AQA Paper 1 units, one per set text."""
    shakes = [dict(u) for u in AQA_SHAKESPEARE]
    shakes[0]["note"] = "Choose one Shakespeare play."
    novels = [dict(u) for u in AQA_NOVELS]
    novels[0]["note"] = "Choose one 19th-century novel."
    return shakes + novels

# WJEC Eduqas poetry anthology from first teaching September 2025 (first assessed summer 2027).
EDUQAS_ANTHOLOGY = [
    "The Schoolboy (William Blake)",
    "I Wandered Lonely as a Cloud (William Wordsworth)",
    "Sonnet 29 (Elizabeth Barrett Browning)",
    "Cousin Kate (Christina Rossetti)",
    "Drummer Hodge (Thomas Hardy)",
    "I Shall Return (Claude McKay)",
    "Disabled (Wilfred Owen)",
    "Decomposition (Zulfikar Ghose)",
    "Catrin (Gillian Clarke)",
    "Kamikaze (Beatrice Garland)",
    "Blackberry Picking (Seamus Heaney)",
    "War Photographer (Carol Ann Duffy)",
    "Dusting the Phone (Jackie Kay)",
    "Remains (Simon Armitage)",
    "Origin Story (Eve L Ewing)",
]
