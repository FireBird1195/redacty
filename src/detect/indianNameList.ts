/**
 * Common Indian first names and surnames, in lower case, for spotting names
 * that have no "Name:" label next to them.
 *
 * Written for this project from common usage across regions and communities
 * (North, South, East, West and North-East; Hindu, Muslim, Sikh, Christian,
 * Jain, Parsi). Roman spellings vary a lot, so common variants are listed
 * separately. This is a list, not a model: a name that isn't here, or is
 * spelled differently, is only found next to a label. Words that are also
 * ordinary English words (Joy, Rose, Hope, More) are left out on purpose.
 *
 * Nothing about a document ever changes this list; it ships with the site.
 */

export const GIVEN_NAMES = new Set(
  `
aarav aarush aarti aarthi aaryan aashay aashish aastha abdul abha abhay abhijeet abhijit abhilash abhimanyu abhinav abhishek abhiram
achyut adarsh adil aditi aditya adnan advait advik afreen afsana afzal agastya ahaan ahana ahmad ahmed aishwarya ajay ajeet ajit
ajinkya akash akbar akhil akhilesh akshara akshat akshay akshita alka alok alpana alpesh altaf amaan aman amandeep amar amarjeet amarnath
ameya amir amit amita amitabh amol amrita amrit amruta amulya anaghaa anagha anamika anand ananya anant anil anika anirban aniruddh
anirudh anish anita anjali anju ankit ankita ankur anmol annapurna anoop anshul anshuman anuj anup anupam anupama anurag anuradha anushka
anvi apoorva aparna apurva aradhya arati archana arif arijit arindam arjun arnav arpit arpita arshad arti arun aruna arundhati arvind
aryan asha ashfaq ashish ashok ashraf ashutosh ashwin ashwini asif aslam atharva atul avantika avinash ayaan ayan ayesha ayush azhar
babita babu badal balaji balbir baldev balraj balwant banu barkha basant bhagat bhagwan bhagyashree bhairav bhanu bharat bharath bharati
bhaskar bhavana bhavesh bhavik bhavna bhavya bhupendra bhushan bijoy bikash bimal binod bipin bipasha birendra bishnu brij brijesh
chaitanya chaitali chakradhar chanchal chandan chander chandni chandra chandrakant chandrashekhar charan charu chetan chetna chhaya chinmay
chintan chirag chitra damini darshan darshana dattatray daya dayanand debashish debasish deblina deepa deepak deepali deepika deepti
devansh devendra devesh devi devika devraj dhanashree dhananjay dhanush dharam dharmendra dharmesh dhiraj dhruv dilip dimple dinesh
dipak dipika disha divya divyansh durga dushyant eesha ekta ekansh esha eshan faisal faiz faizan farah farhan farida farooq fatima
fazal feroz firoz gagan gajendra ganesh gargi gauri gaurav gautam gayatri geeta geetha girish gita gopal gopi gourav govind gulshan
gunjan gurdeep gurmeet gurpreet guru gurvinder hamid hansa hanuman harbhajan hardik hari harish harjeet harpreet harsh harsha harshad
harshada harshit harshita harvinder hasan heena hema hemant hemlata himanshu hina hitesh hrithik huma humera hussain imran inderjeet
indira indrajit indu irfan isha ishaan ishan ishita ishwar jagdish jagjit jai jaideep jaishree jasleen jaspreet jaswant jatin javed
jaya jayant jayanti jayesh jeevan jitendra jyoti kabir kajal kalpana kalyan kamal kamala kamini kamlesh kanak kanchan kanika kapil
karan karishma karthik kartik kashish kaveri kavita kavya kedar keshav ketan ketki khushboo khushi kiran kirti kishan kishore komal
krishna krishnan kriti kshitij kumari kunal kusum lakshman lakshmi lalit lalita lata laxman laxmi leela leena lokesh madhav madhavi
madhu madhuri mahavir mahendra mahesh mahima mallika mamta manasi manav mandar mandeep mangala manish manisha manjiri manju manjula
manmohan manoj manpreet mansi mayank mayur meena meenakshi meera megha meghna mehul milind minakshi mira mitali mohammad mohammed mohan
mohini mohit mohsin monika mridula mrinal mukesh mukul muskan nadeem naina nalini namita namrata nanda nandini narayan narendra naresh
nargis naseem naveen navin navneet nayan nazia neelam neeraj neerja neeta neha nidhi nikhil nikita nilesh nimisha niranjan nirmal
nirmala nisha nishant nitesh nithya nitin nitish niyati om omkar padma pallavi pankaj paras parag parth parul parvati parveen pavan
pawan payal pooja poonam prabhakar prabhat pradeep pradnya prafulla pragati pragya prajakta prakash pramod pranav pranay prasad prasanna
prashant prateek pratibha pratik pratima praveen pravin preeti prem prerna priya priyanka puja punam puneet purnima purushottam
pushpa qasim radha radhika raghav raghu raghunath rahul raj raja rajan rajat rajeev rajendra rajesh rajinder rajiv rajkumar rajni
rakesh rakhi ram ramesh rameshwar rani ranjan ranjana ranjit rashi rashid rashmi ravi ravinder ravindra rehan reena rekha renu reshma
revati riddhi rishi ritesh ritika ritu riya rohan rohini rohit roshan roshni ruchi ruchika rudra rukhsar rupa rupali sachin sadhana
sagar sahil saif sailesh sairam sakshi salim salma sameer samir sana sandeep sandhya sangeeta sanjana sanjay sanjeev sanket santosh
sapna sarah saranya sarika sarita saroj satish satya satyam saurabh savita seema shabana shabnam shahid shahrukh shailendra shailesh
shalini shankar shanti sharad sharmila shashank shashi shefali shekhar shikha shilpa shiv shiva shivam shivani shobha shraddha shravan
shreya shreyas shridhar shrikant shruti shubham shweta siddharth siddhi simran sneha snehal sohail sonal sonali sonam sonia soumya
srinivas sriram subhash subodh sudha sudhir sujata sujit sukhdev sukhwinder sumit sumitra sunanda sundar sunil sunita supriya suraj
surbhi suresh surinder suryakant sushant sushil sushma swapna swati syed tabassum tanmay tanuja tanvi tanya tara tarun tejas tejaswini
trupti tushar uday uma umesh urmila usha utkarsh uttam vaibhav vaishali vandana varsha varun vasant vasudha vedant veena venkat
venkatesh vibha vidya vijay vijaya vikas vikram vimal vinay vineet vinita vinod vipin vipul viraj virat vishakha vishal vishnu
vivek yamini yash yashwant yogesh yogita yusuf zainab zara zeenat zubair
aadesh aadil aakash aaliya abid abrar adithya ajmal akram alisha alok aman amjad amna anees aneesh anirudha anju ansar anwar aqib
arbaaz armaan asad asma atif ayub azeem azim bilal danish ejaz fahad faraz fareed haider hamza haris ilyas iqbal irshad ismail
jameel junaid kaleem kamran karim khalid mehboob mehmood mehnaz mubarak mujeeb mumtaz munir murtaza nafees nasir nawaz nazir nida
noor parvez rafiq rahim rahman raza rehana riyaz rizwan rubina rukhsana saba sabina sadiq sajid salman samina sarfaraz shabbir
shadab shafiq shahnaz shakeel shamim shazia shoaib sultana tahir talat tanveer tariq tausif uzma wasim yasmin zaheer zahid zakir
amanpreet amrinder balvinder baljit daljit gurbachan gurcharan gurjeet gurnam gursharan harinder harman jagmeet jasbir jasdeep
jaskaran jasmeet jasvinder kuldeep kulwant kulwinder lakhwinder manjit navjot navdeep paramjit parminder ranbir ranveer ravneet
sarabjit satnam simarjeet sukhbir sukhpreet sukhjinder tejinder tejpal
abraham alexander alwyn anthony antony george joseph philip samuel simon thomas benny binu biju bindu blessy christopher clement cyril denis derrick elizabeth francis jacob jinu
jibin jijo jincy jinson jobin jomon josna linu liji mathew merin nimmy reji renjith shibu shiny sijo siju sinu soni sunny tintu
anbu anbarasan arul arulmozhi balamurugan bharathi chellam chinnasamy dhanalakshmi elango ezhil ganapathy gomathi ilango jayakumar
kalaiselvi kamalakannan kannan kathir kathiravan kavitha kumaran kumaresan lakshmanan madhavan malathi manikandan mani muthu
muthukumar nagaraj nagarajan palani pandian ponni prabhu priyadharshini rajalakshmi rajasekar rajkumar ramachandran ramalingam
ramasamy ranganathan saravanan selvam selvi senthil shanmugam sivakumar sivaraman sridevi srinivasan subbiah subramanian
sundaram sundari thangam thirumalai uma valli velu venkatesan vignesh yamuna
anil bhaskara chandrika gangadhar girija hanumantha harini jagadish janaki jyothi kavitha krishnamurthy lakshmikanth madhusudan
mallikarjun manjunath nagaraja nagesh narasimha padmini prakasha raghavendra ramakrishna ranganath ravikumar sharada shivakumar
shivaraj shreedhar srikanth subbarao sudhakar sudheer suma umashankar varalakshmi vasanth venugopal
ajith akhila anoop arya aswathy athira bijoy deepu dileep gopika haridas harikrishnan jayan jayasree jishnu kannan krishnakumar
lekha manoj midhun nandana nikhil prasanth rajeesh remya reshmi sabu sajan sajeev sandeep sanoop sarath sreeja sreekumar
sreelakshmi sreenath sujith sunil suresh syam unni vineeth vishnu
abhijit amitava ananda anindita anirban anup arnab arpan atanu ayan bappa biswajit chandana debjani debolina dipankar indranil
jayanta joydeep kakoli kaushik koushik madhumita manas mousumi nabanita partha pradip prosenjit rajarshi ranjit ritwik rupam
saikat samrat sanjib santanu sarmistha shampa shantanu shubhankar sohini sourav saurav souvik subhajit subrata sudipta sumana sumanta suparna
supriyo susanta tanmoy tapas tuhin
aniket ashwini bhagyashri chinmayi gauravi hrishikesh janhavi madhura manasi mrunal nachiket omkar prajakta pranali rasika
rutuja sameeksha sayali shardul shrinivas shubhangi siddhesh sumedh supriya swapnil tanmayee tejaswi vaishnavi vinayak
alpesh bhargav chirag dhaval dhruvi foram hetal hiral jagruti jigar jignesh kinjal krupa maulik mihir nirav nikunj palak parth
pinal rinkal rushabh tejal urvi viral
`
    .split(/\s+/)
    .filter(Boolean),
);

export const SURNAMES = new Set(
  `
acharya adhikari agarwal aggarwal agrawal ahluwalia ahmed ahuja aiyar alam ali ambedkar amin anand ansari apte arora asthana
atwal awasthi babu bagchi bahl bajaj bajwa bakshi bala banerjee banik bansal barman barua baruah basu bedi bhagat bhalla
bhandari bhardwaj bhargava bhasin bhat bhatia bhatnagar bhatt bhattacharjee bhattacharya bhide bhonsle bhosale bhowmick bhuiyan
bhushan bindra biswas bora borah bose brar chabra chadha chakrabarti chakraborty chakravarty chand chandra chatterjee chaturvedi
chaudhary chaudhari chaudhry chauhan chavan chawla cheema chhabra chopra choudhary choudhury chowdhury dalal dalvi damle dang
dange das dasgupta dash datta dave deol desai deshmukh deshpande dev dey dhaliwal dhar dhawan dhillon dhingra dhoni dixit dubey
dutt dutta dwivedi fernandes fernandez gadgil gaikwad gandhi ganguly garg gargi ghosh ghoshal gill goel gokhale goswami gowda
goyal grewal guha gupta handa hegde hussain iyer iyengar jadhav jain jaiswal jha jindal johar joshi kadam kakkar kale kalra kamat
kamath kanwar kapoor kapur karnik kashyap katiyar kaul kaur khan khandelwal khanna khatri khatun khosla khurana kohli kolte kothari
krishnan kulkarni kumar kumari kumawat kurian lal lamba lobo luthra madan mahajan mahapatra mahato maheshwari mahto majumdar
malhotra malik mallick mandal mann mathur mehra mehrotra mehta menon mirza mishra misra mistry mittal modi mohanty mondal mukherjee
mukhopadhyay munshi murthy nadar nag nagar naidu naik nair nambiar namboodiri nanda narang narayan narayanan nath nayak negi
nigam oberoi ojha padhi pai pal panda pande pandey pandit pandya panicker parekh parikh parmar patel pathak pathan patil patnaik
pawar pereira phadke pillai prabhu pradhan prajapati prasad puri purohit qureshi raghavan rai raina rajput ram rana ranade
randhawa rane rao rastogi rathi rathod rathore rawat reddy rizvi rodrigues roy sabharwal sachdev sachdeva saha sahni sahu saini
saksena salvi samant sandhu sangha sanyal sarkar sarma sastry sathe sawant saxena sehgal sen sengupta seth sethi shah shaikh
sharma shastri shekhawat shenoy sheikh shetty shinde shirke shrivastava shukla siddiqui sidhu singh singhal singhania sinha sodhi
solanki soni sood srinivasan srivastava subramaniam subramanian suri swamy syed talwar tandon taneja thakkar thakur thapa thomas
tiwari tomar trivedi tripathi tyagi upadhyay upadhyaya vaidya varghese varma vasudevan venkataraman verma vij vohra vora wadhwa
walia yadav zaidi
abraham agnihotri ambani anwar arya athawale bachchan bahuguna bajpai banerji barot bawa bhagwat bhandare bhanushali bhati
bishnoi borkar chandel chaturvedi chikhale chitnis dabholkar dahiya dalmia dandekar dasari deo deshpande devi dhamija dhanda
dharmadhikari dhupar dongre dsouza duggal farooqui gajjar ganesan gawde ghatge ghorpade godbole gogoi gohil gopal goradia
gulati hashmi hooda jagtap jakhar jamwal jayaraman joseph juneja kadu kanade kanojia karve kelkar khare kher kini kirloskar
kittur kocher korde kotak kotian lad lele limaye mahadik mane manjrekar masand mathew memon mhatre mohite mukund naqvi
nadkarni nagpal naik nambudiri natarajan nene ojha padukone palekar pansare paranjape patkar phatak pillay pinto pradhan
prakash rahman raju ramachandran ramaswamy rangan raut rege sabnis sahasrabuddhe sakhare samant sardesai sarin savant shanbhag
sharif shroff sindhu sobti sule surve tamhane tendulkar thakare thakre thorat tilak trehan uppal vaz vyas wagh wankhede zaveri
alexander antony chacko cherian cyriac eapen george ittycheria jacob kuruvilla mammen mathai ninan oommen pothen philip
samuel scaria simon thampi zachariah
anbalagan annamalai arumugam ayyar ganapathi gounder kandasamy karuppiah krishnamurthy kumaraswamy maran mudaliar murugan
nadar natesan palaniswamy perumal ponnusamy raman ramalingam rengaraj sambandam selvaraj shanmugam sivaraman subbiah
sundaram thevar velayudham venkatesan
banerjee basak bhaumik chanda chowdhuri dasgupta debnath ganguli ghatak goswami halder hazra kar karmakar kundu lahiri maitra
majumder mitra mondol nandi paul poddar ray sarkar sinha
`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Words that sit next to names in documents but are never part of one, plus
 * place words that would make "Gandhi Nagar" or "Patel Road" look like a person.
 */
export const NEVER_IN_A_NAME = new Set(
  `
nagar road marg street lane colony chowk bazar bazaar market path vihar enclave sector block phase park garden gardens society
apartment apartments tower towers complex plaza bank branch ltd limited pvt private company corporation industries enterprises
traders agency agencies stores store hospital clinic school college university institute trust foundation temple mandir masjid
church gurudwara station airport district taluka tehsil village city state india express hotel restaurant cafe stall
sons brothers associates group services solutions technologies systems global international national memorial hall bhavan bhawan
ganj pur puram abad nagaram layout cross main circle chawk
`
    .split(/\s+/)
    .filter(Boolean),
);
