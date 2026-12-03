// The public chat endpoint remains fail-closed until official account authorization is implemented.
export async function handleAiRoutes(request,env,path,{json}){
 if(path!=='/api/ai/chat')return;
 return json({error:'account_connection_unavailable'},503);
}
