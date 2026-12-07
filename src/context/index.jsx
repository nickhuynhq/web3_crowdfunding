import React, { useContext, createContext } from "react";
import toast from 'react-hot-toast';

import {
  createThirdwebClient,
  getContract,
  prepareContractCall,
  readContract,
  sendAndConfirmTransaction,
  toEther,
  toWei,
} from "thirdweb";
import { sepolia } from "thirdweb/chains";
import {
  useActiveAccount,
  useActiveWallet,
  useConnect,
  useDisconnect,
} from "thirdweb/react";
import { createWallet } from "thirdweb/wallets";
import { useNavigate } from "react-router-dom";

export const client = createThirdwebClient({
  clientId: import.meta.env.VITE_CLIENT_ID,
});

const contract = getContract({
  client,
  chain: sepolia,
  address: import.meta.env.VITE_CONTRACT_ADDRESS,
});

const CAMPAIGN_TUPLE =
  "(address owner, string title, string category, string description, uint256 target, uint256 deadline, uint256 amountCollected, string image, address[] donators, uint256[] donations)";

const StateContext = createContext();


export const StateContextProvider = ({ children }) => {
  const navigate = useNavigate();

  const account = useActiveAccount();
  const address = account?.address;

  // Connect to smart wallet
  const { connect: connectWallet } = useConnect();
  const connect = () =>
    connectWallet(async () => {
      const wallet = createWallet("io.metamask");
      await wallet.connect({ client });
      return wallet;
    });

  // Disconnect to smart wallet
  const wallet = useActiveWallet();
  const { disconnect: disconnectWallet } = useDisconnect();
  const disconnect = () => {
    if (wallet) disconnectWallet(wallet);
    return true;
  };

  const publishCampaign = async (form) => {
    try {
      const transaction = prepareContractCall({
        contract,
        method:
          "function createCampaign(address _owner, string _title, string _category, string _description, uint256 _target, uint256 _deadline, string _image) returns (uint256)",
        params: [
          address, // owner
          form.title, // title
          form.category,
          form.description,
          form.target,
          BigInt(new Date(form.deadline).getTime()), // deadline
          form.image,
        ],
      });
      await sendAndConfirmTransaction({ transaction, account });

      toast.success("Campaign published successfully! 🎉")
      console.log("Contract Call Success");
    } catch (error) {
      toast.error("Unable to process campaign. Please try again later.")
      console.log("Contract Call Failure", error);
    }
  };

  const getCampaigns = async () => {
    const campaigns = await readContract({
      contract,
      method: `function getCampaigns() view returns (${CAMPAIGN_TUPLE}[])`,
    });

    const parsedCampaigns = campaigns.map((campaign, i) => ({
      owner: campaign.owner,
      title: campaign.title,
      category: campaign.category,
      description: campaign.description,
      target: toEther(campaign.target),
      deadline: Number(campaign.deadline),
      amountCollected: toEther(campaign.amountCollected),
      image: campaign.image,
      pId: i,
    }));

    return parsedCampaigns;
  };

  const getUserCampaigns = async (userAddress) => {
    const allCampaigns = await getCampaigns();

    const filteredCampaigns = allCampaigns.filter(
      (campaign) => campaign.owner.toLowerCase() === userAddress?.toLowerCase()
    );

    return filteredCampaigns;
  };

  const getSearchCampaigns = async (searchInput) => {
    const allCampaigns = await getCampaigns();

    const filteredCampaigns = allCampaigns.filter(
      (campaign) => campaign.description.toLowerCase().includes(searchInput.toLowerCase()) || campaign.title.toLowerCase().includes(searchInput.toLowerCase())
    );

    return filteredCampaigns;
  };

  const donate = async (pId, amount) => {

    try {
      const transaction = prepareContractCall({
        contract,
        method: "function donateToCampaign(uint256 _id) payable",
        params: [BigInt(pId)],
        value: toWei(amount),
      });
      const data = await sendAndConfirmTransaction({ transaction, account });
      toast.success("Transaction processed successfully! 🎉")
      navigate('/')
      return data;

    } catch (error) {
      const reason = error?.message ?? "";
      if (reason.toLowerCase().includes("insufficient")) {
        toast.error("Insufficient Funds")
      } else {
        toast.error("Unable to make transaction, please try again later.")
      }
      console.log(reason)
      return reason
    }
  };

  const getDonations = async (pId) => {
    const [donators, donations] = await readContract({
      contract,
      method:
        "function getDonators(uint256 _id) view returns (address[], uint256[])",
      params: [BigInt(pId)],
    });

    return donators.map((donator, i) => ({
      donator,
      donation: toEther(donations[i]),
    }));
  };

  return (
    <StateContext.Provider
      value={{
        address,
        contract,
        connect,
        disconnect,
        createCampaign: publishCampaign,
        getCampaigns,
        getUserCampaigns,
        getSearchCampaigns,
        donate,
        getDonations,
      }}
    >
      {children}
    </StateContext.Provider>
  );
};

export const useStateContext = () => useContext(StateContext);
