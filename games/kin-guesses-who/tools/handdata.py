"""Hand-written trait tables (original work for Milo the Mind Reader) for Animals and Objects & Foods.
Each line: Name | traits that are true (~trait = usually/partly true). Everything not listed counts as No."""
ANIMAL_TRAITS = [
 ("a.mammal", "Is it a mammal?"), ("a.bird", "Is it a bird?"), ("a.fish", "Is it a fish?"), ("a.reptile", "Is it a reptile?"), ("a.amphib", "Is it an amphibian?"),
 ("a.insect", "Is it an insect?"), ("a.spider", "Is it a spider, scorpion or other arachnid?"), ("a.crust", "Is it a crab, lobster or other crustacean?"), ("a.mollusc", "Is it a snail, octopus, squid or other mollusc?"),
 ("a.wild", "Does it live in the wild?"), ("a.pet", "Do people commonly keep it as a pet?"), ("a.farm", "Is it a farm animal?"), ("a.water", "Does it live mostly in water?"), ("a.ocean", "Does it live in the sea or ocean?"),
 ("a.fly", "Can it fly?"), ("a.fur", "Does it have fur or hair?"), ("a.feather", "Does it have feathers?"), ("a.scales", "Does it have scales?"), ("a.shell", "Does it have a shell?"),
 ("a.horns", "Does it have horns, antlers or tusks?"), ("a.stripes", "Does it have stripes?"), ("a.spots", "Does it have spots?"), ("a.bw", "Is it black and white?"),
 ("a.venom", "Is it venomous or poisonous?"), ("a.carn", "Does it eat other animals?"), ("a.herb", "Does it eat only plants?"), ("a.night", "Is it mostly active at night?"),
 ("a.big", "Is it bigger than a person?"), ("a.small", "Is it smaller than a house cat?"), ("a.africa", "Does it live in the wild in Africa?"), ("a.asia", "Does it live in the wild in Asia?"),
 ("a.aus", "Does it live in the wild in Australia?"), ("a.amer", "Does it live in the wild in the Americas?"), ("a.cold", "Does it live in icy or polar places?"), ("a.jungle", "Does it live in jungles or rainforests?"),
 ("a.desert", "Does it live in deserts?"), ("a.extinct", "Is it extinct?"), ("a.jump", "Is it known for jumping or hopping?"), ("a.climb", "Does it climb trees?"),
 ("a.eggs", "Does it lay eggs?"), ("a.hooves", "Does it have hooves?"), ("a.long", "Does it have a very long neck, trunk or nose?"), ("a.group", "Does it live in herds, packs, flocks or colonies?"),
 ("a.ride", "Can people ride it?"), ("a.eaten", "Do people commonly eat it?"), ("a.tail", "Does it have a long tail?"), ("a.legs", "Does it have more than four legs?"),
 ("a.danger", "Can it be dangerous to people?"), ("a.colour", "Is it brightly coloured?"), ("a.fast", "Is it known for being very fast?"), ("a.slow", "Is it known for being slow?"),
]
ANIMALS = """
Dog | mammal pet fur carn ~group tail ~danger
Cat | mammal pet fur carn small ~night climb tail
Horse | mammal farm fur herb big hooves ride group tail fast
Cow | mammal farm fur herb big hooves ~horns group eaten ~spots ~bw
Pig | mammal farm herb ~carn eaten ~small
Sheep | mammal farm fur herb group eaten hooves
Goat | mammal farm fur herb horns hooves climb ~eaten
Chicken | bird farm feather eggs eaten small group
Duck | bird farm feather fly eggs water ~eaten small group
Goose | bird farm feather fly eggs water group
Turkey | bird farm feather eggs eaten amer
Rabbit | mammal pet farm fur herb small jump ~eaten group
Hamster | mammal pet fur small herb night
Guinea pig | mammal pet fur small herb amer
Mouse | mammal fur small ~pet night tail group
Rat | mammal fur small ~pet night tail group
Goldfish | fish pet water small scales colour eggs
Parrot | bird pet feather fly colour jungle eggs amer ~africa asia aus group
Canary | bird pet feather fly small colour eggs
Budgerigar | bird pet feather fly small colour aus eggs group
Lion | mammal wild fur carn big africa group danger tail
Tiger | mammal wild fur carn big asia stripes danger jungle tail
Leopard | mammal wild fur carn spots africa asia climb night danger tail
Cheetah | mammal wild fur carn spots africa fast tail
Jaguar | mammal wild fur carn spots amer jungle danger climb tail
Snow leopard | mammal wild fur carn spots asia cold tail climb
Wolf | mammal wild fur carn group amer asia ~cold danger tail
Fox | mammal wild fur carn small night tail ~amer ~asia
Bear | mammal wild fur ~carn big amer asia danger ~climb
Polar bear | mammal wild fur carn big cold danger water
Panda | mammal wild fur herb big asia bw climb
Koala | mammal wild fur herb aus climb ~small
Kangaroo | mammal wild fur herb aus jump big tail group
Elephant | mammal wild herb big africa asia long horns group ~ride danger
Giraffe | mammal wild herb big africa long spots hooves group tail
Zebra | mammal wild fur herb big africa stripes bw hooves group
Rhinoceros | mammal wild herb big africa asia horns danger
Hippopotamus | mammal wild herb big africa water danger group
Gorilla | mammal wild fur herb big africa jungle group climb
Chimpanzee | mammal wild fur africa jungle climb group ~carn
Orangutan | mammal wild fur asia jungle climb herb
Monkey | mammal wild fur climb jungle group africa asia amer tail
Sloth | mammal wild fur herb amer jungle climb slow
Camel | mammal farm fur herb big desert hooves ride africa asia long
Llama | mammal farm fur herb big amer hooves long group
Deer | mammal wild fur herb horns hooves group amer asia fast
Moose | mammal wild fur herb big horns hooves amer cold long
Reindeer | mammal wild farm fur herb big horns hooves cold group ride
Bison | mammal wild fur herb big horns hooves amer group
Squirrel | mammal wild fur small climb tail herb jump
Hedgehog | mammal wild ~pet small night carn
Bat | mammal wild fur fly night small group
Raccoon | mammal wild fur night amer climb small tail
Skunk | mammal wild fur small night amer stripes bw tail
Beaver | mammal wild fur water herb amer tail
Otter | mammal wild fur water carn small tail
Platypus | mammal wild fur water eggs aus carn venom long
Hyena | mammal wild fur carn africa group danger spots night
Meerkat | mammal wild fur small africa desert group carn
Armadillo | mammal wild amer shell small night carn
Mole | mammal wild fur small carn night
Whale | mammal wild water ocean big carn group long
Dolphin | mammal wild water ocean carn group fast
Seal | mammal wild water ocean fur carn cold group
Walrus | mammal wild water ocean big horns cold carn group
Penguin | bird wild feather water ocean cold eggs bw group carn
Eagle | bird wild feather fly carn amer asia africa fast
Owl | bird wild feather fly carn night
Hawk | bird wild feather fly carn fast
Flamingo | bird wild feather fly colour water long group eggs africa amer
Peacock | bird farm feather colour asia eggs tail
Ostrich | bird wild feather big africa eggs fast long ride
Swan | bird wild feather fly water eggs long ~bw
Pigeon | bird wild feather fly small eggs group
Crow | bird wild feather fly small eggs group
Hummingbird | bird wild feather fly small colour amer eggs fast
Toucan | bird wild feather fly colour amer jungle eggs long
Woodpecker | bird wild feather fly small eggs
Seagull | bird wild feather fly ocean eggs group carn
Bald eagle | bird wild feather fly carn amer eggs
Shark | fish wild water ocean carn big danger scales eggs fast
Salmon | fish wild water ocean eaten scales eggs
Tuna | fish wild water ocean eaten scales fast group
Clownfish | fish wild pet water ocean small colour stripes eggs
Piranha | fish wild water amer jungle carn danger small group
Eel | fish wild water long tail carn
Seahorse | fish wild water ocean small tail eggs
Stingray | fish wild water ocean venom carn tail
Octopus | mollusc wild water ocean carn legs ~eaten night
Squid | mollusc wild water ocean carn legs eaten
Jellyfish | wild water ocean venom carn colour danger
Starfish | wild water ocean small carn colour legs
Crab | crust wild water ocean shell legs eaten carn small
Lobster | crust wild water ocean shell legs eaten carn
Shrimp | crust wild water ocean small legs eaten group
Snail | mollusc wild shell small slow herb eggs
Crocodile | reptile wild water carn big scales danger eggs africa asia aus tail
Alligator | reptile wild water carn big scales danger eggs amer tail
Snake | reptile wild scales carn ~venom eggs long tail ~danger
Cobra | reptile wild scales carn venom eggs asia africa danger long tail
Turtle | reptile wild ~pet shell eggs water slow ~ocean
Tortoise | reptile ~pet shell eggs herb slow desert
Lizard | reptile wild ~pet scales small eggs tail carn desert
Chameleon | reptile wild ~pet scales small eggs climb colour africa tail
Komodo dragon | reptile wild scales carn big eggs asia danger tail
Iguana | reptile wild ~pet scales herb amer eggs tail climb
Frog | amphib wild small water eggs jump carn
Toad | amphib wild small eggs jump carn ~venom
Salamander | amphib wild small water eggs tail carn
Axolotl | amphib wild ~pet small water eggs tail amer carn
Butterfly | insect wild fly small colour eggs legs herb
Bee | insect wild farm fly small venom stripes group eggs legs herb
Ant | insect wild small group eggs legs
Ladybug | insect wild fly small colour spots eggs legs carn
Mosquito | insect wild fly small eggs legs danger
Grasshopper | insect wild small jump eggs legs herb
Dragonfly | insect wild fly small eggs legs carn colour fast
Beetle | insect wild small shell eggs legs ~fly
Spider | spider wild small carn ~venom eggs legs
Scorpion | spider wild small carn venom desert eggs legs tail danger
Dinosaur | reptile extinct big ~carn eggs tail scales danger
Mammoth | mammal extinct big fur herb horns long cold
Dodo | bird extinct feather eggs africa
Sabre-toothed cat | mammal extinct fur carn big horns amer danger
Pterosaur | reptile extinct fly carn eggs
"""
OBJ_TRAITS = [
 ("o.food", "Is it a food?"), ("o.drink", "Is it a drink?"), ("o.sweet", "Does it taste sweet?"), ("o.fruit", "Is it a fruit?"), ("o.veg", "Is it a vegetable?"),
 ("o.meat", "Does it contain meat or fish?"), ("o.dairy", "Is it made from milk (or contain a lot of cheese/milk)?"), ("o.baked", "Is it baked, like bread or cake?"),
 ("o.dessert", "Is it a dessert or a sweet treat?"), ("o.fast", "Is it fast food?"), ("o.hot", "Is it usually eaten or drunk hot?"), ("o.spicy", "Is it usually spicy?"),
 ("o.asia", "Does it come from Asian cuisine?"), ("o.italy", "Is it Italian?"), ("o.breakfast", "Is it a typical breakfast food or drink?"), ("o.alcohol", "Does it contain alcohol?"),
 ("o.red", "Is it red?"), ("o.green", "Is it green?"), ("o.yellow", "Is it yellow or orange?"), ("o.brown", "Is it brown?"), ("o.white", "Is it white?"),
 ("o.round", "Is it round?"), ("o.crunchy", "Is it crunchy?"), ("o.tree", "Does it grow on a tree?"),
 ("o.elec", "Does it use electricity or batteries?"), ("o.screen", "Does it have a screen?"), ("o.kitchen", "Is it found in the kitchen?"), ("o.furniture", "Is it furniture?"),
 ("o.wear", "Do you wear it?"), ("o.tool", "Is it a tool?"), ("o.toy", "Is it a toy or game?"), ("o.vehicle", "Is it a vehicle?"), ("o.music", "Is it a musical instrument?"),
 ("o.sport", "Is it used for a sport?"), ("o.metal", "Is it mostly made of metal?"), ("o.wood", "Is it mostly made of wood?"), ("o.glass", "Is it made of glass?"),
 ("o.plastic", "Is it mostly made of plastic?"), ("o.fabric", "Is it made of fabric?"), ("o.paper", "Is it made of paper?"), ("o.pocket", "Does it fit in a pocket?"),
 ("o.bigger", "Is it bigger than a person?"), ("o.wheels", "Does it have wheels?"), ("o.sharp", "Is it sharp?"), ("o.outdoor", "Is it mostly used outdoors?"),
 ("o.bath", "Is it found in the bathroom?"), ("o.office", "Is it used for writing, school or office work?"), ("o.modern", "Was it invented after 1900?"),
 ("o.buttons", "Does it have buttons or keys?"), ("o.holds", "Can it hold liquid?"), ("o.daily", "Do most people use it every day?"), ("o.bedroom", "Is it found in the bedroom?"),
 ("o.legs", "Does it have legs?"), ("o.noise", "Does it make noise or sound?"), ("o.light", "Does it give off light?"), ("o.time", "Does it tell the time?"),
 ("o.cut", "Is it used to cut things?"), ("o.clean", "Is it used for cleaning?"), ("o.pair", "Does it usually come in pairs?"), ("o.heavy", "Is it heavy (hard to lift)?"),
]
OBJECTS = """
Apple | food fruit sweet red ~green round crunchy tree
Banana | food fruit sweet yellow tree breakfast
Orange | food fruit sweet yellow round tree ~breakfast
Strawberry | food fruit sweet red ~dessert
Grapes | food fruit sweet green ~round
Watermelon | food fruit sweet green red round heavy
Pineapple | food fruit sweet yellow sharp
Lemon | food fruit yellow tree round
Cherry | food fruit sweet red round tree
Mango | food fruit sweet yellow tree asia
Peach | food fruit sweet yellow round tree
Pear | food fruit sweet green tree
Coconut | food fruit white brown round tree heavy
Avocado | food fruit green tree
Tomato | food fruit veg red round
Carrot | food veg yellow crunchy
Potato | food veg brown hot
Broccoli | food veg green
Onion | food veg white round
Corn | food veg yellow ~hot
Lettuce | food veg green crunchy
Cucumber | food veg green crunchy
Pumpkin | food veg yellow round heavy
Mushroom | food ~veg brown white
Garlic | food veg white
Pepper | food veg red green ~spicy crunchy
Pizza | food fast italy hot dairy ~meat baked round
Hamburger | food fast meat hot round
Hot dog | food fast meat hot
French fries | food fast hot yellow crunchy
Sandwich | food ~meat baked daily
Spaghetti | food italy hot
Lasagna | food italy hot meat dairy baked
Sushi | food asia meat
Ramen | food asia hot meat
Curry | food asia hot spicy ~meat
Taco | food fast meat spicy hot crunchy
Burrito | food fast meat hot ~spicy
Fried chicken | food fast meat hot crunchy brown
Steak | food meat hot brown
Bacon | food meat hot breakfast crunchy red
Egg | food breakfast white round ~hot
Pancake | food breakfast sweet baked hot round
Waffle | food breakfast sweet baked hot
Cereal | food breakfast crunchy ~sweet daily
Toast | food breakfast baked brown crunchy hot daily
Bread | food baked brown daily
Croissant | food baked breakfast sweet brown
Cheese | food dairy yellow
Butter | food dairy yellow kitchen
Yogurt | food dairy white breakfast sweet
Ice cream | food dessert sweet dairy
Chocolate | food dessert sweet brown
Cake | food dessert sweet baked round
Cookie | food dessert sweet baked brown round crunchy
Donut | food dessert sweet baked round fast
Cupcake | food dessert sweet baked
Pie | food dessert sweet baked round hot
Candy | food dessert sweet
Honey | food sweet yellow
Popcorn | food crunchy white ~sweet hot
Chips | food crunchy yellow fast
Rice | food asia white hot daily
Soup | food hot ~meat holds
Salad | food veg green
Peanut butter | food brown sweet
Noodles | food asia hot
Dumplings | food asia hot meat
Coffee | drink hot brown breakfast daily
Tea | drink hot asia breakfast daily
Milk | drink dairy white breakfast
Orange juice | drink sweet yellow breakfast fruit
Hot chocolate | drink hot sweet brown dairy
Lemonade | drink sweet yellow
Cola | drink sweet brown fast
Water | drink daily
Beer | drink alcohol yellow
Wine | drink alcohol red
Smoothie | drink sweet fruit
Milkshake | drink sweet dairy fast dessert
Phone | elec screen pocket buttons modern daily noise light
Television | elec screen modern noise light heavy
Computer | elec screen buttons modern office noise
Laptop | elec screen buttons modern office
Tablet | elec screen modern
Camera | elec buttons modern ~pocket light
Headphones | elec wear modern noise
Video game console | elec toy modern buttons
Remote control | elec buttons plastic pocket modern
Light bulb | elec glass light round modern
Lamp | elec light furniture bedroom
Refrigerator | elec kitchen bigger heavy daily
Microwave | elec kitchen buttons modern noise heavy light
Oven | elec kitchen heavy hot metal
Toaster | elec kitchen metal modern
Kettle | elec kitchen metal holds noise
Blender | elec kitchen noise sharp
Washing machine | elec heavy noise buttons modern clean
Vacuum cleaner | elec clean noise modern wheels
Hair dryer | elec bath noise modern
Clock | time noise round ~elec
Watch | wear time pocket ~elec ~metal daily
Alarm clock | elec time noise bedroom buttons
Spoon | kitchen metal daily
Fork | kitchen metal sharp daily
Knife | kitchen metal sharp cut daily
Plate | kitchen round daily
Cup | kitchen holds daily
Bottle | holds ~glass ~plastic
Pan | kitchen metal hot holds
Glass | kitchen glass holds
Chair | furniture wood legs daily
Table | furniture wood legs heavy
Bed | furniture bedroom bigger heavy daily legs
Sofa | furniture fabric bigger heavy legs
Desk | furniture wood office legs heavy
Wardrobe | furniture wood bedroom bigger heavy
Mirror | glass bath bedroom
Pillow | bedroom fabric daily pair
Blanket | bedroom fabric
Candle | light hot
Umbrella | outdoor fabric metal
Key | metal pocket daily
Wallet | pocket daily
Backpack | wear fabric office
Shoes | wear pair daily
Socks | wear fabric pair daily
Hat | wear fabric
Glasses | wear glass pair
T-shirt | wear fabric daily
Jeans | wear fabric daily
Dress | wear fabric
Ring | wear metal round pocket
Necklace | wear metal
Gloves | wear fabric pair
Scarf | wear fabric
Toothbrush | bath plastic daily clean
Toothpaste | bath daily clean
Soap | bath clean daily
Towel | bath fabric daily
Toilet | bath heavy daily holds
Bathtub | bath bigger heavy holds
Comb | bath plastic pocket
Scissors | tool metal sharp cut office pair
Hammer | tool metal wood heavy noise
Screwdriver | tool metal sharp
Saw | tool metal sharp cut noise
Ladder | tool bigger metal ~wood outdoor
Broom | clean wood
Pen | office pocket plastic daily
Pencil | office wood pocket sharp
Book | paper office
Notebook | paper office
Newspaper | paper
Envelope | paper office
Map | paper outdoor
Ball | toy sport round outdoor
Doll | toy
Teddy bear | toy fabric bedroom
Kite | toy outdoor fabric
Puzzle | toy paper
Board game | toy paper
Playing cards | toy paper pocket
Yo-yo | toy round pocket
Lego bricks | toy plastic modern
Car | vehicle wheels bigger metal elec modern outdoor heavy noise light
Bicycle | vehicle wheels metal outdoor sport pair
Bus | vehicle wheels bigger metal modern outdoor heavy noise
Train | vehicle wheels bigger metal outdoor heavy noise
Airplane | vehicle wheels bigger metal modern outdoor heavy noise
Boat | vehicle bigger outdoor wood heavy
Motorcycle | vehicle wheels metal modern outdoor noise heavy light
Skateboard | vehicle wheels wood sport outdoor toy modern
Helicopter | vehicle bigger metal modern outdoor noise heavy
Rocket | vehicle bigger metal modern heavy noise light
Guitar | music wood noise
Piano | music wood bigger heavy noise buttons legs
Drum | music round noise wood
Violin | music wood noise
Trumpet | music metal noise
Flute | music metal noise
Microphone | elec music noise modern
Football | sport round outdoor toy
Tennis racket | sport outdoor
Baseball bat | sport wood outdoor
Golf club | sport metal outdoor
Skis | sport outdoor pair
Dumbbell | sport metal heavy pair
Tent | outdoor fabric bigger
Flashlight | elec light pocket ~metal
Battery | elec metal pocket modern
Coin | metal round pocket daily
Credit card | plastic pocket modern daily
Trash can | holds plastic metal daily
Basket | holds wood
Vase | glass holds
Painting | wood fabric
Flag | fabric outdoor
Tree | outdoor wood bigger heavy green
Rock | outdoor heavy brown
"""
def parse(block):
    out = []
    for line in block.strip().splitlines():
        name, _, rest = line.partition("|")
        out.append((name.strip(), rest.split()))
    return out
