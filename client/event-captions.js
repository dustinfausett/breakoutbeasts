// Surface gameplay feedback at the top; ambient audio still plays.
const visible=new Set(['capture','panelraid','districtpanelraid','cash','shopPaid','securitypaid','emote','msg','alert','jam','rattle','muzzleoff','tranquilized','securityalert','power','exitOpen','airMarshal','airReplica','airCageExit','airJump','controlcalled','controlarrived','vaultopen']);
export const showEventCaption=kind=>visible.has(kind);
