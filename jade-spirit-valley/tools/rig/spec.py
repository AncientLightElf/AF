"""Per hero: joint corrections in metres, limb radii (joint by joint), trust in the old labels and hand-placed seeds."""
import numpy as np
SPEC={
 'wyrm':dict(trust=.5,radius=dict(arm=[.10,.075,.055,.06],leg=[.13,.09,.075,.07]),clothcore=2.,core=2.5,adoptmax=60,joints={'upperarm.R':(-.17,1.62,-.02),'forearm.R':(-.32,1.44,-.09),'hand.R':(-.385,1.545,.02),'fingers1.R':(-.415,1.61,.09),'fingers2.R':(-.40,1.645,.13),'thumb1.R':(-.385,1.61,.085),'thumb2.R':(-.36,1.655,.11)},
   seeds=dict(armR=[(-.303,1.454,-.145,.10),(-.368,1.508,-.05,.11),(-.227,1.465,-.136,.05)],armL=[(.368,1.617,.349,.13),(.455,1.465,.415,.12),(.33,1.72,.16,.10),(.282,1.80,.10,.09),(.433,1.768,.09,.12),(.477,1.357,.391,.05),(.24,1.70,.06,.05),(.282,1.9,.0,.07)]),
   pads=[('clavicle.L',(.36,1.62,.25,.27),1.50)]),
 'morvessa':dict(trust=.5,radius=dict(arm=[.075,.06,.045,.06],leg=[.14,.09,.07,.07]),
   seeds=dict(armL=[(.206,1.968,.209,.05),(.147,1.908,.214,.04),(.184,1.893,.271,.05)],armR=[(-.325,1.784,.308,.035)])),
 'paladin':dict(trust=.4,radius=dict(arm=[.13,.09,.07,.07],leg=[.12,.09,.08,.08]),seeds=dict(armL=[(-.042,1.292,.309,.05),(-.013,1.275,.325,.05)])),
 'shirayume':dict(trust=.5,crouch=1,scale=.95,newcloth=0.,legcloth=4.,oldfar=.4,fold=1.9,span=.07,lap=[],press=.16,dc=.10,reach=dict(arm=1.8,leg=2.),face=((-.25,-.18,1),(.96,.2,.27)),radius=dict(arm=[.06,.05,.04,.06],leg=[.11,.075,.05,.05]),joints={'toe.L':(.54,.045,.2),'foot.L':(.462,.10,.09)},
   seeds=dict(armL=[(.303,.77,.516,.07),(.35,.723,.491,.07),(.327,.782,.467,.07),(.29,.70,.50,.06)],armR=[(-.175,.03,.719,.075),(-.10,.03,.70,.08),(-.05,.03,.66,.05),(-.2,.03,.62,.05)],legL=[(.572,.047,.208,.08),(.525,.07,.12,.07),(.467,.12,.073,.06)])),
 'fenwillow':dict(trust=.5,radius=dict(arm=[.055,.045,.035,.05],leg=[.12,.08,.06,.06])),
 'durnhelm':dict(reach=dict(arm=1.5),trust=.5,radius=dict(arm=[.10,.085,.07,.08],leg=[.13,.12,.1,.09])),
}
